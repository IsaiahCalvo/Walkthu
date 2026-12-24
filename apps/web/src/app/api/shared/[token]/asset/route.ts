import { resolveR2ProxyReadUrl } from "@/lib/r2/r2-reads";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareFloorRow,
  type PublicShareMediaRow,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { publicShareCategoryIcon } from "@/lib/walkthrough-read-model/public-share-categories";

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
const UPSTREAM_RESPONSE_HEADERS = [
  "content-length",
  "content-range",
  "etag",
  "last-modified",
] as const;
const SAFE_INLINE_CONTENT_TYPES = new Set([
  "application/pdf",
  "audio/aac",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);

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
  const storagePath = new URL(request.url).searchParams.get("path");
  if (!isValidStoragePath(storagePath)) {
    return new Response(headOnly ? null : "Bad asset path", { status: 400 });
  }

  const asset = await resolvePublicShareAsset(token, storagePath);
  if (!asset) {
    return new Response(headOnly ? null : "Asset not found", { status: 404 });
  }

  const fetched = await fetchSharedAsset({
    token,
    storagePath: asset.storagePath,
    method: headOnly ? "HEAD" : "GET",
    range: request.headers.get("range"),
  });
  if (!fetched) {
    return new Response(headOnly ? null : "Could not load asset", {
      status: 500,
    });
  }

  const { upstream, usedHeadRangeFallback } = fetched;
  const delivery = assetDelivery(asset);
  const headers = assetHeaders(asset, delivery, upstream.headers);

  if (upstream.status === 416) {
    await upstream.body?.cancel();
    return new Response(null, {
      status: 416,
      headers: rangeNotSatisfiableHeaders(headers),
    });
  }

  let status = upstream.status;
  if (headOnly && usedHeadRangeFallback && !request.headers.has("range")) {
    const total = contentRangeTotal(headers.get("content-range"));
    if (total) {
      headers.set("content-length", total);
      headers.delete("content-range");
      status = 200;
    }
  }

  if (headOnly) {
    await upstream.body?.cancel();
    return new Response(null, { status, headers });
  }

  return new Response(upstream.body, { status, headers });
}

async function fetchUpstreamUrl(input: {
  url: string;
  method: "GET" | "HEAD";
  range: string | null;
}): Promise<{ upstream: Response; usedHeadRangeFallback: boolean }> {
  const upstream = await fetch(input.url, {
    method: input.method,
    headers: input.range ? { Range: input.range } : undefined,
    cache: "no-store",
  });
  if (input.method !== "HEAD" || upstream.status !== 405) {
    return { upstream, usedHeadRangeFallback: false };
  }

  await upstream.body?.cancel();
  const fallback = await fetch(input.url, {
    method: "GET",
    headers: { Range: input.range ?? "bytes=0-0" },
    cache: "no-store",
  });
  return { upstream: fallback, usedHeadRangeFallback: true };
}

async function tryFetchSharedAssetFromR2(input: {
  token: string;
  storagePath: string;
  method: "GET" | "HEAD";
  range: string | null;
}): Promise<
  { upstream: Response; usedHeadRangeFallback: boolean } | null
> {
  // Only called after resolvePublicShareAsset verified the share token and
  // confirmed storagePath belongs to that share's bundle.
  const r2Url = await resolveR2ProxyReadUrl(
    input.storagePath,
    SIGNED_URL_TTL_SECONDS,
  ).catch(() => null);
  if (!r2Url) return null;

  try {
    const { upstream, usedHeadRangeFallback } = await fetchUpstreamUrl({
      url: r2Url,
      method: input.method,
      range: input.range,
    });
    if (upstream.ok || upstream.status === 206 || upstream.status === 416) {
      return { upstream, usedHeadRangeFallback };
    }
    console.warn("[share:asset-r2-fetch-failed]", {
      tokenPrefix: safeTokenPrefix(input.token),
      storagePath: input.storagePath,
      status: upstream.status,
    });
    await upstream.body?.cancel();
  } catch (error) {
    console.warn("[share:asset-r2-fetch-error]", {
      tokenPrefix: safeTokenPrefix(input.token),
      storagePath: input.storagePath,
      message: error instanceof Error ? error.message : "unknown error",
    });
  }
  return null;
}

async function fetchSharedAsset(input: {
  token: string;
  storagePath: string;
  method: "GET" | "HEAD";
  range: string | null;
}): Promise<
  { upstream: Response; usedHeadRangeFallback: boolean } | null
> {
  const r2Result = await tryFetchSharedAssetFromR2(input);
  if (r2Result) return r2Result;

  try {
    const { data, error } = await createSupabaseAdminClient()
      .storage.from("walkthrough-assets")
      .createSignedUrl(input.storagePath, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) {
      console.warn("[share:asset-sign-failed]", {
        tokenPrefix: safeTokenPrefix(input.token),
        storagePath: input.storagePath,
        message: error?.message ?? "no signed URL returned",
      });
      return null;
    }

    const { upstream, usedHeadRangeFallback } = await fetchUpstreamUrl({
      url: data.signedUrl,
      method: input.method,
      range: input.range,
    });
    return validatedUpstream(input, upstream, usedHeadRangeFallback);
  } catch (error) {
    console.warn("[share:asset-admin-unavailable]", {
      tokenPrefix: safeTokenPrefix(input.token),
      message: error instanceof Error ? error.message : "unknown error",
    });
    return null;
  }
}

async function validatedUpstream(
  input: { token: string; storagePath: string },
  upstream: Response,
  usedHeadRangeFallback: boolean,
): Promise<
  { upstream: Response; usedHeadRangeFallback: boolean } | null
> {
  if (upstream.ok || upstream.status === 206 || upstream.status === 416) {
    return { upstream, usedHeadRangeFallback };
  }

  console.warn("[share:asset-fetch-failed]", {
    tokenPrefix: safeTokenPrefix(input.token),
    storagePath: input.storagePath,
    status: upstream.status,
  });
  await upstream.body?.cancel();
  return null;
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

  if (await publicShareCategoryIcon(supabase, bundle.rows, storagePath)) {
    return {
      storagePath,
      filename: basename(storagePath),
      contentType: contentTypeForStoragePath(storagePath),
    };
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
  return /^[a-zA-Z0-9/_.,=@ -]+$/.test(value);
}

function assetHeaders(
  asset: PublicShareAsset,
  delivery: { contentType: string; disposition: "inline" | "attachment" },
  upstreamHeaders: Headers,
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", delivery.contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set(
    "Content-Disposition",
    contentDisposition(delivery.disposition, asset.filename),
  );
  for (const name of UPSTREAM_RESPONSE_HEADERS) {
    const value = upstreamHeaders.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function contentDisposition(
  disposition: "inline" | "attachment",
  filename: string,
): string {
  const sanitized = filename.toWellFormed().replace(/\p{Cc}/gu, "") || "asset";
  const fallback = sanitized
    .replace(/[^\x20-\x7e]/gu, "_")
    .replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(sanitized).replace(
    /['()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function assetDelivery(asset: PublicShareAsset): {
  contentType: string;
  disposition: "inline" | "attachment";
} {
  const contentType = asset.contentType?.toLowerCase() ?? null;
  if (contentType && SAFE_INLINE_CONTENT_TYPES.has(contentType)) {
    return { contentType, disposition: "inline" };
  }
  return {
    contentType: "application/octet-stream",
    disposition: "attachment",
  };
}

function rangeNotSatisfiableHeaders(source: Headers): Headers {
  const headers = new Headers();
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Length", "0");
  headers.set("X-Content-Type-Options", "nosniff");
  const contentRange = source.get("content-range");
  if (contentRange && /^bytes \*\/\d+$/.test(contentRange)) {
    headers.set("Content-Range", contentRange);
  }
  return headers;
}

function contentRangeTotal(value: string | null): string | null {
  if (!value) return null;
  return /\/(\d+)$/.exec(value)?.[1] ?? null;
}

function basename(storagePath: string): string {
  return storagePath.split("/").pop() || "asset";
}

function contentTypeForMedia(kind: string, storagePath: string): string | null {
  const lower = storagePath.toLowerCase();
  if (kind === "audio") {
    if (lower.endsWith(".webm")) return "audio/webm";
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    if (lower.endsWith(".mp4")) return "audio/mp4";
    if (lower.endsWith(".m4a")) return "audio/x-m4a";
    if (lower.endsWith(".aac")) return "audio/aac";
    if (lower.endsWith(".wav")) return "audio/wav";
    return null;
  }
  if (kind === "video") {
    if (lower.endsWith(".mp4")) return "video/mp4";
    if (lower.endsWith(".mov")) return "video/quicktime";
    if (lower.endsWith(".m4v")) return "video/x-m4v";
    if (lower.endsWith(".webm")) return "video/webm";
    return null;
  }
  if (kind === "photo") {
    const contentType = contentTypeForStoragePath(storagePath);
    return contentType?.startsWith("image/") ? contentType : null;
  }
  return null;
}

function contentTypeForStoragePath(storagePath: string): string | null {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".m4v")) return "video/x-m4v";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".m4a")) return "audio/x-m4a";
  if (lower.endsWith(".aac")) return "audio/aac";
  if (lower.endsWith(".wav")) return "audio/wav";
  return null;
}

function safeTokenPrefix(token: string): string {
  return `${token.slice(0, 8)}...`;
}
