import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export type EmbedPdfAssetPayload = {
  base64: string;
  originalFilename: string | null;
  storagePath: string;
};

export async function getDevEmbedPdfAssetPayload(
  assetId: string,
): Promise<EmbedPdfAssetPayload | null> {
  if (process.env.NODE_ENV === "production") return null;

  const supabase = createSupabaseAdminClient();
  const { data: asset, error } = await supabase
    .from("floor_assets")
    .select("id,format,storage_path,original_filename")
    .eq("id", assetId)
    .eq("format", "pdf")
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !asset) return null;

  const { data: file, error: downloadError } = await supabase.storage
    .from("walkthrough-assets")
    .download(asset.storage_path);

  if (downloadError || !file) return null;

  const bytes = await file.arrayBuffer();
  return {
    base64: Buffer.from(bytes).toString("base64"),
    originalFilename: asset.original_filename ?? null,
    storagePath: asset.storage_path,
  };
}
