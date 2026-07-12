import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareFloorRow,
  type PublicShareMediaRow,
} from "@/lib/walkthrough-read-model/public-share-assembler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type PublicShareAsset = {
  storagePath: string;
  filename: string;
  contentType: string | null;
};

const MAX_STORAGE_PATH_LENGTH = 1024;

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

  let file: Blob | null = null;
  try {
    const { data, error } = await createSupabaseAdminClient()
      .storage.from("walkthrough-assets")
      .download(asset.storagePath);
    if (error || !data) {
      console.warn("[share:asset-download-failed]", {
        tokenPrefix: safeTokenPrefix(token),
        storagePath: asset.storagePath,
        message: error?.message ?? "no file returned",
      });
      return new Response(headOnly ? null : "Could not load asset", {
        status: 500,
      });
    }
    file = data;
  } catch (error) {
    console.warn("[share:asset-admin-unavailable]", {
      tokenPrefix: safeTokenPrefix(token),
      message: error instanceof Error ? error.message : "unknown error",
    });
    return new Response(headOnly ? null : "Could not load asset", {
      status: 500,
    });
  }

  const contentType = file.type || asset.contentType || "application/octet-stream";
  const headers = assetHeaders(asset, contentType, file.size);
  if (headOnly) {
    return new Response(null, { status: 200, headers });
  }

  const bytes = await file.arrayBuffer();
  const range = parseRange(request.headers.get("range"), bytes.byteLength);
  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${bytes.byteLength}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new Response(bytes.slice(range.start, range.end + 1), {
      status: 206,
      headers,
    });
  }

  return new Response(bytes, { status: 200, headers });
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
  if (value.startsWith("/") || value.includes("..") || value.includes("\\")) {
    return false;
  }
  return !/[\u0000-\u001f\u007f]/.test(value);
}

function assetHeaders(
  asset: PublicShareAsset,
  contentType: string,
  fileSize: number,
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Content-Length", String(fileSize));
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "no-store");
  headers.set(
    "Content-Disposition",
    `inline; filename="${asset.filename.replace(/["\r\n]/g, "")}"`,
  );
  return headers;
}

function parseRange(range: string | null, fileSize: number) {
  if (!range) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) return null;

  const [, startText, endText] = match;
  if (!startText && !endText) return null;

  let start = startText ? Number(startText) : fileSize - Number(endText);
  let end = endText ? Number(endText) : fileSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  start = Math.max(0, Math.floor(start));
  end = Math.min(fileSize - 1, Math.floor(end));
  if (start > end || start >= fileSize) return null;

  return { start, end };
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
