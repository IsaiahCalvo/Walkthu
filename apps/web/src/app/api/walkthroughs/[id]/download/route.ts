import { inIdChunks } from "@/lib/in-id-chunks";
import { Zip, ZipPassThrough } from "fflate";
import { getCurrentUser } from "@/lib/auth";
import { createStorageBlobReader } from "@/lib/r2/r2-reads";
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

  const { data: assetRows, error: assetsError } = await inIdChunks<AssetRow>(assetIds, (ids) => supabase
    .from("floor_assets")
    .select("id,storage_path,original_filename,format")
    .in("id", ids)
    .is("deleted_at", null));
  if (assetsError) return new Response("Could not load the document", { status: 500 });
  const byId = new Map((assetRows ?? []).map((row) => [row.id, row]));
  const seen = new Set<string>();
  const assets: AssetRow[] = [];
  for (const assetId of assetIds) {
    const row = byId.get(assetId);
    if (!row?.storage_path || seen.has(row.storage_path)) continue;
    seen.add(row.storage_path);
    assets.push(row);
  }
  if (!assets.length) return new Response("This document has no plan file", { status: 404 });

  const readBlob = createStorageBlobReader({
    bucket: supabase.storage.from("walkthrough-assets"),
    storagePaths: assets.map((row) => row.storage_path),
  });
  const title = safeFileName(String(walkthrough.name ?? ""), "plan");
  if (assets.length === 1) {
    const [row] = assets;
    const { data, error } = await readBlob(row.storage_path);
    if (error || !data) return new Response("Could not download the plan file", { status: 502 });
    const ext = extensionOf(row);
    // A single plan takes the document's name, as Survey's download does.
    return new Response(data.stream(), {
      headers: {
        "Content-Type": CONTENT_TYPE[ext] ?? "application/octet-stream",
        "Content-Length": String(data.size),
        "Content-Disposition": attachment(`${title}.${ext}`),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const names = new Set<string>();
  const entries = assets.map((row) => {
    const base = safeFileName((row.original_filename ?? "").replace(/\.[a-z0-9]{2,5}$/i, ""), safeFileName(walkthrough.name ?? "", "plan"));
    const full = `${base}.${extensionOf(row)}`;
    let name = full;
    for (let n = 2; names.has(name); n += 1) name = full.replace(/(\.[a-z0-9]+)$/i, ` (${n})$1`);
    names.add(name);
    return { name, storagePath: row.storage_path };
  });
  return new Response(zipStream(entries, readBlob), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": attachment(`${title}.zip`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * The plans in one zip, read and sent one at a time: Cloudflare gives a
 * request 128 MB, so the zip is never held whole. A plan that can't be read
 * breaks the stream, and Home says the download failed.
 */
function zipStream(
  entries: { name: string; storagePath: string }[],
  readBlob: ReturnType<typeof createStorageBlobReader>,
): ReadableStream<Uint8Array> {
  let zip: Zip;
  let next = 0;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, final) => {
        if (error) return controller.error(error);
        controller.enqueue(chunk);
        if (final) controller.close();
      });
    },
    async pull() {
      const entry = entries[next];
      next += 1;
      if (!entry) return zip.end();
      const { data, error } = await readBlob(entry.storagePath);
      if (error || !data) throw new Error("Could not read a plan file");
      const file = new ZipPassThrough(entry.name);
      zip.add(file);
      file.push(new Uint8Array(await data.arrayBuffer()), true);
    },
  });
}
