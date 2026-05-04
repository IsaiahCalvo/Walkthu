import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";

type FloorAssetRow = {
  id: string;
  format: string;
  storage_path: string;
  original_filename: string | null;
};

function copyHeader(source: Headers, target: Headers, name: string) {
  const value = source.get(name);
  if (value) target.set(name, value);
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { assetId } = await ctx.params;
  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("floor_assets")
    .select("id,format,storage_path,original_filename")
    .eq("id", assetId)
    .eq("format", "pdf")
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error("[floor-asset-file] lookup failed", {
      assetId,
      message: error.message,
      code: error.code,
    });
    return new Response("Could not load PDF", { status: 500 });
  }

  if (!asset) {
    return new Response("PDF not found", { status: 404 });
  }

  const row = asset as FloorAssetRow;
  const { data: signed, error: signError } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, 60 * 10);

  if (signError || !signed?.signedUrl) {
    console.error("[floor-asset-file] signing failed", {
      assetId,
      message: signError?.message ?? "no signed URL returned",
    });
    return new Response("Could not load PDF", { status: 500 });
  }

  const upstreamHeaders = new Headers();
  copyHeader(request.headers, upstreamHeaders, "range");
  copyHeader(request.headers, upstreamHeaders, "if-range");

  const upstream = await fetch(signed.signedUrl, {
    headers: upstreamHeaders,
    cache: "no-store",
  });

  if (!upstream.ok && upstream.status !== 206) {
    console.error("[floor-asset-file] storage fetch failed", {
      assetId,
      status: upstream.status,
      statusText: upstream.statusText,
    });
  }

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("content-type") ?? "application/pdf");
  headers.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes");
  headers.set("Cache-Control", "private, no-store");
  headers.set(
    "Content-Disposition",
    `inline; filename="${(row.original_filename ?? "floor-plan.pdf").replace(/"/g, "")}"`,
  );
  copyHeader(upstream.headers, headers, "content-length");
  copyHeader(upstream.headers, headers, "content-range");
  copyHeader(upstream.headers, headers, "etag");
  copyHeader(upstream.headers, headers, "last-modified");

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}
