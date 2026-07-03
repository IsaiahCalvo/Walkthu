import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareFloorRow,
  type PublicShareMediaRow,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import {
  clientIpFromHeaders,
  limit,
  rateLimitHeaders,
  tooManyRequestsResponse,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type PublicShareAsset = {
  storagePath: string;
  filename: string;
  contentType: string | null;
};

const MAX_STORAGE_PATH_LENGTH = 1024;
const SIGNED_URL_TTL_SECONDS = 120;

// Public share bytes are token+path scoped and content-addressed (a replaced
// upload gets a new storage path), so a short shared cache window is safe per
// the audit (HIGH-3) and lets a CDN/browser absorb repeat opens of the same
// share link. Note: a revoked link may still serve a cached copy for up to this
// window. Do NOT apply public caching to any authenticated route.
const SHARE_ASSET_CACHE_CONTROL = "public, max-age=300";

// Response headers that must flow through from Storage so pdf.js range requests
// and progressive loading keep working (mirrors floor-assets/file/route.ts).
const UPSTREAM_PASSTHROUGH_HEADERS = [
  "content-length",
  "content-range",
  "etag",
  "last-modified",
] as const;

export async function GET(
  request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<Response> {
  return serveSharedAsset(request, ctx, false);
}

export async function HEAD(
  request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<Response> {
  return serveSharedAsset(request, ctx, true);
}

async function serveSharedAsset(
  request: Request,
  ctx: { params: Promise<{ token: string }> },
  headOnly: boolean,
): Promise<Response> {
  const { token } = await ctx.params;

  // Unauthenticated egress: cap per-IP and per share token so a forwarded link
  // can't be looped for unbounded Storage downloads. IP is derived from the
  // platform forwarded headers, never a raw client value (request-identity.ts).
  // The `share-asset` cap is fan-out-aware (one page open = one request per
  // asset) and is a SEPARATE bucket from the `share-page` render guard, so a
  // normal multi-asset load never trips it — see rate-limit-policies.ts.
  const ip = clientIpFromHeaders(request.headers);
  const [ipGate, tokenGate] = await Promise.all([
    limit("share-asset", ip, "ip"),
    limit("share-asset", token, "token"),
  ]);
  const gate = !ipGate.allowed ? ipGate : !tokenGate.allowed ? tokenGate : null;
  if (gate) {
    if (headOnly) {
      return new Response(null, { status: 429, headers: rateLimitHeaders(gate) });
    }
    return tooManyRequestsResponse(gate);
  }

  const storagePath = new URL(request.url).searchParams.get("path");
  if (!isValidStoragePath(storagePath)) {
    return new Response(headOnly ? null : "Bad asset path", { status: 400 });
  }

  const asset = await resolvePublicShareAsset(token, storagePath);
  if (!asset) {
    return new Response(headOnly ? null : "Asset not found", { status: 404 });
  }

  // Fetch through a short-lived signed URL instead of storage.download():
  // download() buffers the whole asset (up to 100MB) before the first byte can
  // be sent, while proxying the fetch Response streams bytes as they arrive and
  // lets Storage honor Range (returning 206 + Content-Range) upstream — the same
  // pattern as floor-assets/file/route.ts.
  const upstream = await fetchSharedAssetFromStorage(
    token,
    asset.storagePath,
    headOnly ? null : request.headers.get("range"),
  );
  if (!upstream) {
    return new Response(headOnly ? null : "Could not load asset", {
      status: 500,
    });
  }

  const contentType =
    upstream.headers.get("content-type") ||
    asset.contentType ||
    "application/octet-stream";
  const headers = assetHeaders(asset, contentType, upstream);

  if (headOnly) {
    // Only headers are needed; drop the body without downloading it.
    await upstream.body?.cancel();
    return new Response(null, { status: 200, headers });
  }

  return new Response(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers,
  });
}

// Sign the storage object and fetch it, passing any Range straight through so
// Storage returns 206 + Content-Range. Returns null on a signing/fetch failure.
async function fetchSharedAssetFromStorage(
  token: string,
  storagePath: string,
  rangeHeader: string | null,
): Promise<Response | null> {
  try {
    const { data: signed, error } = await createSupabaseAdminClient()
      .storage.from("walkthrough-assets")
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

    if (error || !signed?.signedUrl) {
      console.warn("[share:asset-sign-failed]", {
        tokenPrefix: safeTokenPrefix(token),
        storagePath,
        message: error?.message ?? "no signed URL returned",
      });
      return null;
    }

    const upstreamHeaders = new Headers();
    if (rangeHeader) upstreamHeaders.set("Range", rangeHeader);
    const upstream = await fetch(signed.signedUrl, { headers: upstreamHeaders });

    if (!upstream.ok) {
      console.warn("[share:asset-fetch-failed]", {
        tokenPrefix: safeTokenPrefix(token),
        storagePath,
        status: upstream.status,
      });
      await upstream.body?.cancel();
      return null;
    }

    return upstream;
  } catch (error) {
    console.warn("[share:asset-admin-unavailable]", {
      tokenPrefix: safeTokenPrefix(token),
      message: error instanceof Error ? error.message : "unknown error",
    });
    return null;
  }
}

async function resolvePublicShareAsset(
  token: string,
  storagePath: string,
): Promise<PublicShareAsset | null> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("get_public_share_walkthrough", {
    p_token: token,
  });
  if (error) {
    console.warn("[share:asset-rpc-failed]", {
      tokenPrefix: safeTokenPrefix(token),
      message: error.message,
    });
    return null;
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) return null;

  for (const floor of bundle.rows.floors ?? []) {
    const asset = assetFromFloor(storagePath, floor);
    if (asset) return asset;
  }

  for (const media of bundle.rows.mediaAssets ?? []) {
    const asset = assetFromMedia(storagePath, media);
    if (asset) return asset;
  }

  return null;
}

function assetFromFloor(
  storagePath: string,
  floor: PublicShareFloorRow,
): PublicShareAsset | null {
  const asset = (floor.floor_assets ?? []).find(
    (candidate) => candidate.storage_path === storagePath,
  );
  if (!asset) return null;
  return {
    storagePath: asset.storage_path,
    filename: asset.original_filename ?? basename(asset.storage_path),
    contentType:
      asset.format === "pdf"
        ? "application/pdf"
        : contentTypeForStoragePath(asset.storage_path),
  };
}

function assetFromMedia(
  storagePath: string,
  media: PublicShareMediaRow,
): PublicShareAsset | null {
  if (media.storage_path !== storagePath) return null;
  return {
    storagePath: media.storage_path,
    filename: basename(media.storage_path),
    contentType: contentTypeForMedia(media.kind, media.storage_path),
  };
}

function isValidStoragePath(value: string | null): value is string {
  if (!value || value.length > MAX_STORAGE_PATH_LENGTH) return false;
  if (value.startsWith("/") || value.includes("..")) return false;
  return /^[a-zA-Z0-9/_.,=@-]+$/.test(value);
}

function assetHeaders(
  asset: PublicShareAsset,
  contentType: string,
  upstream: Response,
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", SHARE_ASSET_CACHE_CONTROL);
  headers.set(
    "Content-Disposition",
    `inline; filename="${asset.filename.replace(/["\r\n]/g, "")}"`,
  );
  // Flow Content-Length/Content-Range/ETag/Last-Modified through from Storage so
  // range loading and conditional requests keep working.
  for (const name of UPSTREAM_PASSTHROUGH_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function basename(storagePath: string): string {
  return storagePath.split("/").pop() || "asset";
}

function contentTypeForMedia(kind: string, storagePath: string): string | null {
  if (kind === "audio") return "audio/webm";
  if (kind === "video") return "video/mp4";
  if (kind === "photo") return contentTypeForStoragePath(storagePath);
  return contentTypeForStoragePath(storagePath);
}

function contentTypeForStoragePath(storagePath: string): string | null {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  return null;
}

function safeTokenPrefix(token: string): string {
  return `${token.slice(0, 8)}...`;
}
