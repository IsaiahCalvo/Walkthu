import { zipSync } from "fflate";
import { getCurrentUser } from "@/lib/auth";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Home's Download (KAL-907 round 4): the plan file a walkthrough was made
 * from, as Survey's Download gives a document's PDF. Each page's current
 * plan file (its floor's active asset), once even when several pages come
 * from one PDF. One file comes as itself; plans from several files come in
 * one zip. Every read goes through the person's own client, so RLS decides
 * what they may download, as it decides what they may open.
 */
type AssetRow = { id: string; storage_path: string; original_filename: string | null; format: string | null };

const MAX_TOTAL_BYTES = 500 * 1024 * 1024;

const CONTENT_TYPE: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  heic: "image/heic",
  heif: "image/heif",
  webp: "image/webp",
  vsdx: "application/vnd.ms-visio.drawing",
};

function safeFileName(name: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
  return clean || fallback;
}

function extensionOf(row: AssetRow): string {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(row.original_filename ?? "")?.[1];
  return (fromName ?? row.format ?? "pdf").toLowerCase();
}

function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const supabase = await createClient();

  const { data: walkthrough, error: walkthroughError } = await supabase
    .from("walkthroughs")
    .select("id,name")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (walkthroughError) return new Response("Could not load the document", { status: 500 });
  if (!walkthrough) return new Response("Document not found", { status: 404 });

  const { data: floors, error: floorsError } = await supabase
    .from("floors")
    .select("active_asset_id,level_index")
    .eq("walkthrough_id", id)
    .is("deleted_at", null)
    .not("active_asset_id", "is", null)
    .order("level_index", { ascending: true });
  if (floorsError) return new Response("Could not load the document", { status: 500 });
  const assetIds = [...new Set((floors ?? []).flatMap((floor: { active_asset_id?: unknown }) =>
    typeof floor.active_asset_id === "string" ? [floor.active_asset_id] : []))];
  if (!assetIds.length) return new Response("This document has no plan file", { status: 404 });

  const { data: assetRows, error: assetsError } = await supabase
    .from("floor_assets")
    .select("id,storage_path,original_filename,format")
    .in("id", assetIds)
    .is("deleted_at", null);
  if (assetsError) return new Response("Could not load the document", { status: 500 });
  const byId = new Map((assetRows as AssetRow[] | null ?? []).map((row) => [row.id, row]));
  const seen = new Set<string>();
  const assets: AssetRow[] = [];
  for (const assetId of assetIds) {
    const row = byId.get(assetId);
    if (!row?.storage_path || seen.has(row.storage_path)) continue;
    seen.add(row.storage_path);
    assets.push(row);
  }
  if (!assets.length) return new Response("This document has no plan file", { status: 404 });

  const bucket = supabase.storage.from("walkthrough-assets");
  const files: Array<{ name: string; bytes: Uint8Array<ArrayBuffer>; ext: string }> = [];
  let total = 0;
  for (const row of assets) {
    const { data, error } = await downloadStorageBlobViaR2({ bucket, storagePath: row.storage_path });
    if (error || !data) return new Response("Could not download the plan file", { status: 502 });
    const bytes = new Uint8Array(await data.arrayBuffer());
    total += bytes.byteLength;
    if (total > MAX_TOTAL_BYTES) return new Response("The plan files are too large to download together", { status: 413 });
    const ext = extensionOf(row);
    const base = safeFileName((row.original_filename ?? "").replace(/\.[a-z0-9]{2,5}$/i, ""), safeFileName(walkthrough.name ?? "", "plan"));
    files.push({ name: `${base}.${ext}`, bytes, ext });
  }

  const title = safeFileName(String(walkthrough.name ?? ""), "plan");
  if (files.length === 1) {
    const [file] = files;
    // A single plan takes the document's name, as Survey's download does.
    const name = `${title}.${file.ext}`;
    return new Response(file.bytes, {
      headers: {
        "Content-Type": CONTENT_TYPE[file.ext] ?? "application/octet-stream",
        "Content-Length": String(file.bytes.byteLength),
        "Content-Disposition": attachment(name),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    let name = file.name;
    for (let n = 2; entries[name]; n += 1) name = file.name.replace(/(\.[a-z0-9]+)$/i, ` (${n})$1`);
    entries[name] = file.bytes;
  }
  const zip = new Uint8Array(zipSync(entries, { level: 0 }));
  return new Response(zip, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zip.byteLength),
      "Content-Disposition": attachment(`${title}.zip`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
