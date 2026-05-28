import { getCurrentUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type FloorAssetRow = {
  id: string;
  format: string;
  storage_path: string;
  original_filename: string | null;
};

type CachedPdf = {
  bytes: ArrayBuffer;
  expiresAt: number;
  fileSize: number;
  row: FloorAssetRow;
};

const PDF_CACHE_TTL_MS = 5 * 60 * 1000;
const pdfCache = new Map<string, CachedPdf>();

function pdfHeaders(row: FloorAssetRow, fileSize?: number, contentType = "application/pdf") {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "private, max-age=300");
  headers.set(
    "Content-Disposition",
    `inline; filename="${(row.original_filename ?? "floor-plan.pdf").replace(/"/g, "")}"`,
  );
  if (typeof fileSize === "number") {
    headers.set("Content-Length", String(fileSize));
  }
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

async function getPdfAsset(assetId: string) {
  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("floor_assets")
    .select("id,format,storage_path,original_filename")
    .eq("id", assetId)
    .eq("format", "pdf")
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error("[floor-asset-file] lookup failed", JSON.stringify({
      assetId,
      message: error.message,
      code: error.code,
    }));
    return { row: null, response: new Response("Could not load PDF", { status: 500 }) };
  }

  if (!asset) {
    if (process.env.NODE_ENV !== "production") {
      const admin = createSupabaseAdminClient();
      const { data: devAsset, error: devError } = await admin
        .from("floor_assets")
        .select("id,format,storage_path,original_filename")
        .eq("id", assetId)
        .eq("format", "pdf")
        .is("deleted_at", null)
        .maybeSingle();

      if (devError) {
        console.error("[floor-asset-file] dev fallback lookup failed", JSON.stringify({
          assetId,
          message: devError.message,
          code: devError.code,
        }));
      }

      if (devAsset) {
        console.log("[floor-asset-file] dev fallback asset lookup", JSON.stringify({
          assetId,
          storagePath: devAsset.storage_path,
        }));
        return { row: devAsset as FloorAssetRow, response: null };
      }
    }

    return { row: null, response: new Response("PDF not found", { status: 404 }) };
  }

  return { row: asset as FloorAssetRow, response: null };
}

async function downloadPdf(row: FloorAssetRow) {
  const supabase = process.env.NODE_ENV !== "production"
    ? createSupabaseAdminClient()
    : await createClient();
  return supabase.storage
    .from("walkthrough-assets")
    .download(row.storage_path);
}

function cacheKey(row: FloorAssetRow) {
  return `${row.id}:${row.storage_path}`;
}

function responseFromBytes(row: FloorAssetRow, bytes: ArrayBuffer, rangeHeader: string | null) {
  const fileSize = bytes.byteLength;
  const range = parseRange(rangeHeader, fileSize);
  const headers = pdfHeaders(row, fileSize);

  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${fileSize}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new Response(bytes.slice(range.start, range.end + 1), {
      status: 206,
      headers,
    });
  }

  return new Response(bytes.slice(0), {
    status: 200,
    headers,
  });
}

function responseFromCache(cached: CachedPdf, rangeHeader: string | null) {
  const response = responseFromBytes(cached.row, cached.bytes, rangeHeader);
  response.headers.set("X-Walkthrough-PDF-Cache", "hit");
  return response;
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user && process.env.NODE_ENV === "production") {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
      url: request.url,
    }));
    return new Response("Unauthorized", { status: 401 });
  }
  if (!user) {
    console.log("[floor-asset-file] dev fallback unauthenticated PDF request", JSON.stringify({
      method: request.method,
      url: request.url,
    }));
  }

  const { assetId } = await ctx.params;
  const { row, response: assetResponse } = await getPdfAsset(assetId);
  if (assetResponse || !row) return assetResponse!;

  const key = cacheKey(row);
  const cached = pdfCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    if (process.env.NODE_ENV !== "production") {
      console.log("[floor-asset-file] serving cached PDF", JSON.stringify({
        assetId,
        storagePath: row.storage_path,
        method: request.method,
        range: request.headers.get("range"),
        fileSize: cached.fileSize,
      }));
    }
    const cachedResponse = responseFromCache(cached, request.headers.get("range"));
    if (new URL(request.url).searchParams.get("embedpdf") === "1") {
      cachedResponse.headers.set("Content-Type", "application/octet-stream");
    }
    return cachedResponse;
  }
  if (cached) {
    pdfCache.delete(key);
  }

  const { data: file, error: downloadError } = await downloadPdf(row);

  if (downloadError || !file) {
    console.error("[floor-asset-file] storage download failed", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      message: downloadError?.message ?? "no file returned",
    }));
    return new Response("Could not load PDF", { status: 500 });
  }

  const bytes = await file.arrayBuffer();
  pdfCache.set(key, {
    bytes,
    expiresAt: Date.now() + PDF_CACHE_TTL_MS,
    fileSize: file.size,
    row,
  });

  if (process.env.NODE_ENV !== "production") {
    console.log("[floor-asset-file] serving PDF", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      method: request.method,
      range: request.headers.get("range"),
      fileType: file.type,
      fileSize: file.size,
    }));
  }

  const response = responseFromBytes(row, bytes, request.headers.get("range"));
  if (new URL(request.url).searchParams.get("embedpdf") === "1") {
    response.headers.set("Content-Type", "application/octet-stream");
  }
  response.headers.set("X-Walkthrough-PDF-Cache", "miss");
  return response;
}

export async function HEAD(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user && process.env.NODE_ENV === "production") {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
      url: request.url,
    }));
    return new Response(null, { status: 401 });
  }
  if (!user) {
    console.log("[floor-asset-file] dev fallback unauthenticated PDF HEAD", JSON.stringify({
      method: request.method,
      url: request.url,
    }));
  }

  const { assetId } = await ctx.params;
  const { row, response } = await getPdfAsset(assetId);
  if (response || !row) {
    return new Response(null, {
      status: response?.status ?? 404,
      headers: response?.headers,
    });
  }

  let fileSize: number | undefined;
  const key = cacheKey(row);
  const cached = pdfCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    fileSize = cached.fileSize;
  } else if (process.env.NODE_ENV !== "production") {
    const { data: file, error: downloadError } = await downloadPdf(row);
    if (!downloadError && file) {
      const bytes = await file.arrayBuffer();
      pdfCache.set(key, {
        bytes,
        expiresAt: Date.now() + PDF_CACHE_TTL_MS,
        fileSize: file.size,
        row,
      });
      fileSize = file.size;
    }
  }

  const headers = pdfHeaders(
    row,
    fileSize,
    new URL(request.url).searchParams.get("embedpdf") === "1"
      ? "application/octet-stream"
      : "application/pdf",
  );
  if (process.env.NODE_ENV !== "production") {
    console.log("[floor-asset-file] serving PDF HEAD", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      method: request.method,
      range: request.headers.get("range"),
      contentType: headers.get("Content-Type"),
      disposition: headers.get("Content-Disposition"),
    }));
  }

  return new Response(null, {
    status: 200,
    headers,
  });
}
