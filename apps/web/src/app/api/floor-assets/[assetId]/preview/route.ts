import { createClient } from "@/utils/supabase/server";
import { PRIVATE_IMMUTABLE_PREVIEW_CACHE } from "@/lib/http-cache";
import { openFloorFile } from "@/lib/r2/open-floor-file";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_PREVIEW_BYTES = 300 * 1024;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** From the R2 copy, for one database call. */
async function openedPreview(supabase: Supabase, assetId: string): Promise<Blob | null> {
  const opened = await openFloorFile(supabase, assetId, { firstPage: true });
  if (!opened) return null;
  try {
    const response = await fetch(opened.url, { cache: "no-store" });
    if (response.ok) return await response.blob();
    await response.body?.cancel();
  } catch {
    // R2 did not answer: Storage has the same bytes.
  }
  return null;
}

async function storedPreview(supabase: Supabase, assetId: string): Promise<Blob | Response> {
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
  if (/not found/i.test((downloadError as Error | null)?.message ?? "")) {
    // Its page was closed before the picture went up.
    return new Response("Preview not found", { status: 404 });
  }
  if (downloadError || !data) {
    return new Response("Could not load preview", { status: 500 });
  }
  return data;
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const { assetId } = await ctx.params;
  const supabase = await createClient();
  const image = (await openedPreview(supabase, assetId)) ?? (await storedPreview(supabase, assetId));
  if (image instanceof Response) return image;

  const bytes = new Uint8Array(await image.arrayBuffer());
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
