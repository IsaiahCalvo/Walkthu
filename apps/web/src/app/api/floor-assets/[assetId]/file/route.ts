import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import {
  clientIpFromHeaders,
  limit,
  rateLimitHeaders,
  type RateLimitResult,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type FloorAssetRow = {
  id: string;
  format: string;
  storage_path: string;
  original_filename: string | null;
};

// Storage bytes for a given URL are immutable: the read model appends a
// ?v=<hash of storage_path> to the proxy URL (see storage-urls.ts), so a
// replaced upload gets a brand-new URL. That makes a long private max-age safe
// and lets tab re-opens hit the browser cache instead of re-downloading.
const BROWSER_CACHE_CONTROL = "private, max-age=3600, stale-while-revalidate=86400";
const SIGNED_URL_TTL_SECONDS = 120;

// Response headers that must flow through from storage so pdf.js range
// requests and progressive loading keep working.
const UPSTREAM_PASSTHROUGH_HEADERS = [
  "content-length",
  "content-range",
  "etag",
  "last-modified",
] as const;

function pdfHeaders(row: FloorAssetRow) {
  const headers = new Headers();
  headers.set("Content-Type", "application/pdf");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", BROWSER_CACHE_CONTROL);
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

// Fetch the object through a short-lived signed URL instead of
// supabase.storage.download(): download() buffers the whole file before the
// first byte can be sent, while proxying the fetch Response streams bytes to
// pdf.js as they arrive and passes Range requests straight through.
async function fetchPdfFromStorage(row: FloorAssetRow, rangeHeader: string | null) {
  const supabase = await createClient();
  const { data: signed, error } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_URL_TTL_SECONDS);

  if (error || !signed?.signedUrl) {
    console.error("[floor-asset-file] signing failed", JSON.stringify({
      assetId: row.id,
      storagePath: row.storage_path,
      message: error instanceof Error ? error.message : "no signed URL returned",
    }));
    return null;
  }

  const upstreamHeaders = new Headers();
  if (rangeHeader) upstreamHeaders.set("Range", rangeHeader);
  const upstream = await fetch(signed.signedUrl, { headers: upstreamHeaders });

  if (!upstream.ok) {
    console.error("[floor-asset-file] storage fetch failed", JSON.stringify({
      assetId: row.id,
      storagePath: row.storage_path,
      status: upstream.status,
    }));
    return null;
  }

  return upstream;
}

function proxiedHeaders(row: FloorAssetRow, upstream: Response) {
  const headers = pdfHeaders(row);
  for (const name of UPSTREAM_PASSTHROUGH_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

// Per-user cap (primary) plus a per-IP guard so browsing can't be looped into
// unbounded signed-URL fetches + Storage egress. Returns the tripped decision,
// or null when the request is under budget.
async function assetProxyGate(
  request: Request,
  userId: string,
): Promise<RateLimitResult | null> {
  const [userGate, ipGate] = await Promise.all([
    limit("asset-proxy", userId, "user"),
    limit("asset-proxy", clientIpFromHeaders(request.headers), "ip"),
  ]);
  if (!userGate.allowed) return userGate;
  if (!ipGate.allowed) return ipGate;
  return null;
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
    }));
    return new Response("Unauthorized", { status: 401 });
  }

  const gate = await assetProxyGate(request, user.id);
  if (gate) {
    return new Response("Too many requests. Please slow down.", {
      status: 429,
      headers: rateLimitHeaders(gate),
    });
  }

  const { assetId } = await ctx.params;
  const { row, response: assetResponse } = await getPdfAsset(assetId);
  if (assetResponse || !row) return assetResponse!;

  const upstream = await fetchPdfFromStorage(row, request.headers.get("range"));
  if (!upstream) {
    return new Response("Could not load PDF", { status: 500 });
  }

  if (process.env.NODE_ENV !== "production") {
    console.log("[floor-asset-file] streaming PDF", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      method: request.method,
      range: request.headers.get("range"),
      upstreamStatus: upstream.status,
      contentLength: upstream.headers.get("content-length"),
    }));
  }

  return new Response(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers: proxiedHeaders(row, upstream),
  });
}

export async function HEAD(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
    }));
    return new Response(null, { status: 401 });
  }

  const gate = await assetProxyGate(request, user.id);
  if (gate) {
    return new Response(null, { status: 429, headers: rateLimitHeaders(gate) });
  }

  const { assetId } = await ctx.params;
  const { row, response } = await getPdfAsset(assetId);
  if (response || !row) {
    return new Response(null, {
      status: response?.status ?? 404,
      headers: response?.headers,
    });
  }

  const upstream = await fetchPdfFromStorage(row, null);
  if (!upstream) {
    return new Response(null, { status: 500 });
  }
  // Only the headers are needed; drop the body without downloading it.
  await upstream.body?.cancel();

  return new Response(null, {
    status: 200,
    headers: proxiedHeaders(row, upstream),
  });
}
