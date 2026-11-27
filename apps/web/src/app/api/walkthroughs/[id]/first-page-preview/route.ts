import { createClient } from "@/utils/supabase/server";
import { PRIVATE_SHORT_PREVIEW_CACHE } from "@/lib/http-cache";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_PREVIEW_BYTES = 300 * 1024;

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("active_asset_id")
    .eq("walkthrough_id", id)
    .is("deleted_at", null)
    .not("active_asset_id", "is", null)
    .order("level_index", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (floorError || !floor?.active_asset_id) {
    return new Response("Preview not found", { status: 404 });
  }

  const { data: preview, error: previewError } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .eq("source_asset_id", floor.active_asset_id)
    .eq("kind", "raster")
    .eq("format", "jpeg")
    .eq("original_filename", "first-page.jpg")
    .is("deleted_at", null)
    .maybeSingle();
  if (previewError || !preview) {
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
      "Cache-Control": PRIVATE_SHORT_PREVIEW_CACHE,
      "Content-Length": String(bytes.byteLength),
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
