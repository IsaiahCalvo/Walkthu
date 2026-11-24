import { getCurrentUser } from "@/lib/auth";
import { reportR2CopyMissing } from "@/lib/r2/r2-miss";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The viewer calls this when the R2 link it got for a PDF would not load, then
// opens the PDF through /file instead. See lib/r2/r2-miss.ts.
export async function POST(
  _request: Request,
  ctx: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { assetId } = await ctx.params;
  // The user's own client is the access check: RLS hides assets they can't see.
  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("floor_assets")
    .select("id,storage_path")
    .eq("id", assetId)
    .eq("format", "pdf")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return Response.json({ error: "Lookup failed" }, { status: 500 });
  if (!asset?.storage_path) {
    return Response.json({ error: "PDF not found" }, { status: 404 });
  }

  const outcome = await reportR2CopyMissing(asset.storage_path as string);
  return Response.json({ outcome });
}
