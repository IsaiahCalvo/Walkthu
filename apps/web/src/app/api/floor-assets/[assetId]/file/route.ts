import { getCurrentUser } from "@/lib/auth";
import { PRIVATE_PDF_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  type ServerTiming,
  withServerTiming,
} from "@/lib/performance/server-timing";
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

function pdfHeaders(row: FloorAssetRow, contentType = "application/pdf") {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", PRIVATE_PDF_CACHE);
  headers.set(
    "Content-Disposition",
    `inline; filename="${(row.original_filename ?? "floor-plan.pdf").replace(/"/g, "")}"`,
  );
  return headers;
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
    return { row: null, response: new Response("PDF not found", { status: 404 }) };
  }

  return { row: asset as FloorAssetRow, response: null };
}

async function createSignedPdfUrl(row: FloorAssetRow) {
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_PDF_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.error("[floor-asset-file] signed URL failed", JSON.stringify({
      assetId: row.id,
      storagePath: row.storage_path,
      message: error?.message ?? "no signed URL returned",
    }));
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

  return {
    upstream: await fetch(signedUrl, {
      method: "GET",
      headers: { Range: range ?? "bytes=0-0" },
      cache: "no-store",
    }),
    usedHeadRangeFallback: true,
  };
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
  const signedUrl = await timing.measure("signed-url", () =>
    createSignedPdfUrl(row),
  );
  if (!signedUrl) {
    return new Response("Could not load PDF", { status: 500 });
  }

  const range = request.headers.get("range");
  const { upstream, usedHeadRangeFallback } = await timing.measure(
    "storage-fetch",
    () =>
      fetchSignedPdf({
        signedUrl,
        method,
        range,
      }),
  );

  if (!upstream.ok && upstream.status !== 206) {
    console.error("[floor-asset-file] storage stream failed", JSON.stringify({
      assetId: row.id,
      storagePath: row.storage_path,
      method,
      range,
      status: upstream.status,
    }));
    return new Response("Could not load PDF", { status: 500 });
  }

  const embedPdf = new URL(request.url).searchParams.get("embedpdf") === "1";
  const headers = pdfHeaders(
    row,
    embedPdf ? "application/octet-stream" : "application/pdf",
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
    console.log("[floor-asset-file] streaming PDF", JSON.stringify({
      assetId: row.id,
      storagePath: row.storage_path,
      method,
      range,
      status,
      contentLength: headers.get("content-length"),
      contentRange: headers.get("content-range"),
      contentType: headers.get("content-type"),
    }));
  }

  return new Response(method === "HEAD" ? null : upstream.body, {
    status,
    headers,
  });
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const timing = createServerTiming();
  const user = await timing.measure("auth", () => getCurrentUser());
  if (!user) {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
    }));
    return withServerTiming(new Response("Unauthorized", { status: 401 }), timing);
  }

  const { assetId } = await timing.measure("params", () => ctx.params);
  const { row, response: assetResponse } = await timing.measure("asset", () =>
    getPdfAsset(assetId),
  );
  if (assetResponse || !row) return withServerTiming(assetResponse!, timing);

  const response = await proxyPdfFromStorage({
    row,
    request,
    method: "GET",
    timing,
  });
  return withServerTiming(response, timing);
}

export async function HEAD(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const timing = createServerTiming();
  const user = await timing.measure("auth", () => getCurrentUser());
  if (!user) {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
    }));
    return withServerTiming(new Response(null, { status: 401 }), timing);
  }

  const { assetId } = await timing.measure("params", () => ctx.params);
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

  const pdfResponse = await proxyPdfFromStorage({
    row,
    request,
    method: "HEAD",
    timing,
  });
  return withServerTiming(pdfResponse, timing);
}
