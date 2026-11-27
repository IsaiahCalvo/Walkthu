import { createClient } from "@/utils/supabase/server";
import { PRIVATE_IMMUTABLE_PREVIEW_CACHE } from "@/lib/http-cache";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_PREVIEW_BYTES = 300 * 1024;

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const { assetId } = await ctx.params;
  const supabase = await createClient();
  const { data: preview, error } = await supabase
    .from("floor_assets")
    .select("id,storage_path")
    .eq("source_asset_id", assetId)
    .eq("kind", "raster")
    .eq("format", "jpeg")
    .eq("original_filename", "first-page.jpg")
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !preview) {
    return new Response("Preview not found", { status: 404 });
  }

  const { data, error: downloadError } = await downloadStorageBlobViaR2({
    bucket: supabase.storage.from("walkthrough-assets"),
    storagePath: preview.storage_path,
  });
  if (downloadError || !data) {
    return new Response("Could not load preview", { status: 500 });
  }

  const bytes = new Uint8Array(await data.arrayBuffer());
  if (
    bytes.byteLength === 0 ||
    bytes.byteLength > MAX_PREVIEW_BYTES ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return new Response("Invalid preview", { status: 422 });
  }

  return new Response(bytes, {
    headers: {
      "Cache-Control": PRIVATE_IMMUTABLE_PREVIEW_CACHE,
      "Content-Length": String(bytes.byteLength),
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
