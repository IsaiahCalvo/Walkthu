import { getCurrentUser } from "@/lib/auth";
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

function pdfHeaders(row: FloorAssetRow, fileSize?: number) {
  const headers = new Headers();
  headers.set("Content-Type", "application/pdf");
  headers.set("Accept-Ranges", "none");
  headers.set("Cache-Control", "private, no-store");
  headers.set(
    "Content-Disposition",
    `inline; filename="${(row.original_filename ?? "floor-plan.pdf").replace(/"/g, "")}"`,
  );
  if (typeof fileSize === "number") {
    headers.set("Content-Length", String(fileSize));
  }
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

export async function GET(
  request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    console.error("[floor-asset-file] unauthorized request", JSON.stringify({
      method: request.method,
      url: request.url,
    }));
    return new Response("Unauthorized", { status: 401 });
  }

  const { assetId } = await ctx.params;
  const { row, response } = await getPdfAsset(assetId);
  if (response || !row) return response!;

  const supabase = await createClient();
  const { data: file, error: downloadError } = await supabase.storage
    .from("walkthrough-assets")
    .download(row.storage_path);

  if (downloadError || !file) {
    console.error("[floor-asset-file] storage download failed", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      message: downloadError?.message ?? "no file returned",
    }));
    return new Response("Could not load PDF", { status: 500 });
  }

  const headers = pdfHeaders(row, file.size);

  if (process.env.NODE_ENV !== "production") {
    console.log("[floor-asset-file] serving PDF", JSON.stringify({
      assetId,
      storagePath: row.storage_path,
      method: request.method,
      range: request.headers.get("range"),
      fileType: file.type,
      fileSize: file.size,
      contentType: headers.get("Content-Type"),
      disposition: headers.get("Content-Disposition"),
    }));
  }

  return new Response(file, {
    status: 200,
    headers,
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
      url: request.url,
    }));
    return new Response(null, { status: 401 });
  }

  const { assetId } = await ctx.params;
  const { row, response } = await getPdfAsset(assetId);
  if (response || !row) {
    return new Response(null, {
      status: response?.status ?? 404,
      headers: response?.headers,
    });
  }

  const headers = pdfHeaders(row);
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
