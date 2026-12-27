import { getCurrentUser } from "@/lib/auth";
import { contentDisposition } from "@/lib/content-disposition";
import { PRIVATE_PDF_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  type ServerTiming,
  withServerTiming,
} from "@/lib/performance/server-timing";
import { openFloorFile } from "@/lib/r2/open-floor-file";
import { resolveR2ProxyReadUrl } from "@/lib/r2/r2-reads";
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

const SIGNED_PDF_URL_TTL_SECONDS = 5 * 60;

/** A plan is a PDF or a picture; an export reads either one from here. */
const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpeg: "image/jpeg",
  heic: "image/heic",
};

function pdfHeaders(
  row: Pick<FloorAssetRow, "original_filename">,
  contentType: string,
) {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", PRIVATE_PDF_CACHE);
  headers.set("Vary", "Cookie");
  headers.set(
    "Content-Disposition",
    contentDisposition("inline", row.original_filename || "floor-plan.pdf"),
  );
  return headers;
}

async function getPdfAsset(assetId: string) {
  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("floor_assets")
    .select("id,format,storage_path,original_filename")
    .eq("id", assetId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error(
      "[floor-asset-file] lookup failed",
      JSON.stringify({
        assetId,
        message: error.message,
        code: error.code,
      }),
    );
    return {
      row: null,
      response: new Response("Could not load PDF", { status: 500 }),
    };
  }

  if (!asset || !CONTENT_TYPES[asset.format]) {
    return {
      row: null,
      response: new Response("Plan not found", { status: 404 }),
    };
  }

  return { row: asset as FloorAssetRow, response: null };
}

async function createSignedPdfUrl(row: FloorAssetRow) {
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_PDF_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.error(
      "[floor-asset-file] signed URL failed",
      JSON.stringify({
        assetId: row.id,
        storagePath: row.storage_path,
        message: error?.message ?? "no signed URL returned",
      }),
    );
    return null;
  }

  return data.signedUrl;
}

function copyStorageHeaders(headers: Headers, upstreamHeaders: Headers) {
  for (const name of [
    "content-length",
    "content-range",
    "etag",
    "last-modified",
  ]) {
    const value = upstreamHeaders.get(name);
    if (value) headers.set(name, value);
  }
}

function parseContentRangeTotal(value: string | null): string | null {
  if (!value) return null;
  const match = /\/(\d+)$/.exec(value);
  return match?.[1] ?? null;
}

function isUsableUpstreamStatus(status: number) {
  return (status >= 200 && status < 300) || status === 206 || status === 416;
}

async function fetchSignedPdf({
  signedUrl,
  method,
  range,
}: {
  signedUrl: string;
  method: "GET" | "HEAD";
  range: string | null;
}): Promise<{ upstream: Response; usedHeadRangeFallback: boolean }> {
  const upstream = await fetch(signedUrl, {
    method,
    headers: range ? { Range: range } : undefined,
    cache: "no-store",
  });

  if (method !== "HEAD" || upstream.status !== 405) {
    return { upstream, usedHeadRangeFallback: false };
  }

  await upstream.body?.cancel();
  return {
    upstream: await fetch(signedUrl, {
      method: "GET",
      headers: { Range: range ?? "bytes=0-0" },
      cache: "no-store",
    }),
    usedHeadRangeFallback: true,
  };
}

async function tryFetchPdfFromR2({
  row,
  method,
  range,
  timing,
}: {
  row: FloorAssetRow;
  method: "GET" | "HEAD";
  range: string | null;
  timing: ServerTiming;
}): Promise<{ upstream: Response; usedHeadRangeFallback: boolean } | null> {
  const r2Url = await timing.measure("r2-url", () =>
    resolveR2ProxyReadUrl(row.storage_path, SIGNED_PDF_URL_TTL_SECONDS).catch(
      () => null,
    ),
  );
  if (!r2Url) return null;

  try {
    const result = await timing.measure("r2-fetch", () =>
      fetchSignedPdf({ signedUrl: r2Url, method, range }),
    );
    if (isUsableUpstreamStatus(result.upstream.status)) {
      return result;
    }
    await result.upstream.body?.cancel();
    console.warn(
      "[floor-asset-file] r2 fetch failed, falling back to storage",
      JSON.stringify({
        assetId: row.id,
        storagePath: row.storage_path,
        method,
        range,
        status: result.upstream.status,
      }),
    );
  } catch (error) {
    console.warn(
      "[floor-asset-file] r2 fetch errored, falling back to storage",
      JSON.stringify({
        assetId: row.id,
        storagePath: row.storage_path,
        method,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }
  return null;
}

async function proxyPdfFromStorage({
  row,
  request,
  method,
  timing,
}: {
  row: FloorAssetRow;
  request: Request;
  method: "GET" | "HEAD";
  timing: ServerTiming;
}) {
  // The user's own Supabase client signs the path first (storage.objects RLS
  // check). Only after it succeeds may the Cloudflare R2 copy stand in.
  const signedUrl = await timing.measure("signed-url", () =>
    createSignedPdfUrl(row),
  );
  if (!signedUrl) {
    return new Response("Could not load PDF", { status: 500 });
  }

  const range = request.headers.get("range");
  const r2Result = await tryFetchPdfFromR2({ row, method, range, timing });
  const { upstream, usedHeadRangeFallback } =
    r2Result ??
    (await timing.measure("storage-fetch", () =>
      fetchSignedPdf({ signedUrl, method, range }),
    ));

  if (!isUsableUpstreamStatus(upstream.status)) {
    console.error(
      "[floor-asset-file] storage stream failed",
      JSON.stringify({
        assetId: row.id,
        storagePath: row.storage_path,
        method,
        range,
        status: upstream.status,
      }),
    );
    return new Response("Could not load PDF", { status: 500 });
  }

  return pdfResponse({ row, request, method, upstream, usedHeadRangeFallback });
}

async function pdfResponse({
  row,
  request,
  method,
  upstream,
  usedHeadRangeFallback,
}: {
  row: Pick<FloorAssetRow, "id" | "format" | "original_filename">;
  request: Request;
  method: "GET" | "HEAD";
  upstream: Response;
  usedHeadRangeFallback: boolean;
}) {
  const range = request.headers.get("range");
  const embedPdf = new URL(request.url).searchParams.get("embedpdf") === "1";
  const headers = pdfHeaders(
    row,
    embedPdf ? "application/octet-stream" : CONTENT_TYPES[row.format]!,
  );
  copyStorageHeaders(headers, upstream.headers);
  let status = upstream.status;
  if (usedHeadRangeFallback && !range) {
    const total = parseContentRangeTotal(headers.get("content-range"));
    if (total) {
      headers.set("content-length", total);
      headers.delete("content-range");
      status = 200;
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log("[floor-asset-file] streaming PDF", {
      assetId: row.id,
      method,
      range,
      status,
      contentLength: headers.get("content-length"),
      contentRange: headers.get("content-range"),
    });
  }

  if (method === "HEAD") {
    await upstream.body?.cancel();
  }

  return new Response(method === "HEAD" ? null : upstream.body, {
    status,
    headers,
  });
}

/**
 * The R2 copy for one database call (KAL-980), which carries the access check
 * the sign-in, row and signing calls below make one by one. pdf.js asks for a
 * plan in many small ranges, so each saved call counts.
 */
async function openedPdfResponse(
  request: Request,
  assetId: string,
  method: "GET" | "HEAD",
  timing: ServerTiming,
): Promise<Response | null> {
  const opened = await timing.measure("open", async () =>
    openFloorFile(await createClient(), assetId),
  );
  if (!opened || !CONTENT_TYPES[opened.format]) return null;
  try {
    const { upstream, usedHeadRangeFallback } = await timing.measure("r2-fetch", () =>
      fetchSignedPdf({ signedUrl: opened.url, method, range: request.headers.get("range") }),
    );
    if (isUsableUpstreamStatus(upstream.status)) {
      return pdfResponse({
        row: { id: assetId, format: opened.format, original_filename: opened.originalFilename },
        request,
        method,
        upstream,
        usedHeadRangeFallback,
      });
    }
    await upstream.body?.cancel();
  } catch {
    // R2 did not answer: Storage has the same bytes.
  }
  return null;
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const timing = createServerTiming();
  const { assetId } = await timing.measure("params", () => ctx.params);
  const opened = await openedPdfResponse(request, assetId, "GET", timing);
  if (opened) return withServerTiming(opened, timing);

  const user = await timing.measure("auth", () => getCurrentUser());
  if (!user) {
    return withServerTiming(
      new Response("Unauthorized", { status: 401 }),
      timing,
    );
  }

  const { row, response } = await timing.measure("asset", () =>
    getPdfAsset(assetId),
  );
  if (response || !row) return withServerTiming(response!, timing);

  return withServerTiming(
    await proxyPdfFromStorage({ row, request, method: "GET", timing }),
    timing,
  );
}

export async function HEAD(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const timing = createServerTiming();
  const { assetId } = await timing.measure("params", () => ctx.params);
  const opened = await openedPdfResponse(request, assetId, "HEAD", timing);
  if (opened) return withServerTiming(opened, timing);

  const user = await timing.measure("auth", () => getCurrentUser());
  if (!user) {
    return withServerTiming(new Response(null, { status: 401 }), timing);
  }

  const { row, response } = await timing.measure("asset", () =>
    getPdfAsset(assetId),
  );
  if (response || !row) {
    return withServerTiming(
      new Response(null, {
        status: response?.status ?? 404,
        headers: response?.headers,
      }),
      timing,
    );
  }

  return withServerTiming(
    await proxyPdfFromStorage({ row, request, method: "HEAD", timing }),
    timing,
  );
}
