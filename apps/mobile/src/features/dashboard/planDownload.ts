// Home's Download on the phone (KAL-907 round 5), as Walkthru web's round 4
// Download (/api/walkthroughs/[id]/download) and Survey's: the plan file a
// walkthrough was made from, each page's current plan file once. Every read
// goes through your own sign-in, so the database decides what you may
// download, as it decides what you may open.
import { Linking, Platform, Share } from "react-native";
import * as files from "expo-file-system/legacy";
import { supabase } from "@/lib/supabase";

export type PlanFile = { url: string; name: string };

function safeFileName(name: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
  return clean || fallback;
}

function extensionOf(row: { original_filename?: unknown; format?: unknown }): string {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(typeof row.original_filename === "string" ? row.original_filename : "")?.[1];
  return (fromName ?? (typeof row.format === "string" ? row.format : null) ?? "pdf").toLowerCase();
}

/** The plan files of one walkthrough, in page order, each with a short-lived link. */
export async function planFiles(doc: { id: string; name: string }): Promise<PlanFile[]> {
  const floors = await supabase.from("floors").select("active_asset_id,level_index")
    .eq("walkthrough_id", doc.id).is("deleted_at", null).not("active_asset_id", "is", null)
    .order("level_index", { ascending: true });
  if (floors.error) throw new Error("Could not load the document.");
  const assetIds = [...new Set((floors.data ?? []).flatMap((floor: { active_asset_id?: unknown }) =>
    typeof floor.active_asset_id === "string" ? [floor.active_asset_id] : []))];
  if (!assetIds.length) throw new Error("This document has no plan file.");
  const assets = await supabase.from("floor_assets").select("id,storage_path,source_asset_id,original_filename,format")
    .eq("walkthrough_id", doc.id).in("id", assetIds).is("deleted_at", null);
  if (assets.error || !Array.isArray(assets.data)) throw new Error("Could not load the document.");
  type Asset = { id: string; storage_path: string; source_asset_id?: string | null; original_filename?: string | null; format?: string | null };
  const byId = new Map((assets.data as Asset[]).map((row) => [row.id, row]));
  // A page drawn from a PDF points at that PDF; the PDF is the file, once.
  const sourceIds = [...new Set(assetIds.map((id) => byId.get(id)?.source_asset_id ?? id))];
  const missing = sourceIds.filter((id) => !byId.has(id));
  if (missing.length) {
    const more = await supabase.from("floor_assets").select("id,storage_path,source_asset_id,original_filename,format")
      .eq("walkthrough_id", doc.id).in("id", missing).is("deleted_at", null);
    for (const row of (more.data ?? []) as Asset[]) byId.set(row.id, row);
  }
  const rows = sourceIds.map((id) => byId.get(id)).filter((row): row is Asset => Boolean(row?.storage_path));
  if (!rows.length) throw new Error("This document has no plan file.");
  const out: PlanFile[] = [];
  for (const [index, row] of rows.entries()) {
    const signed = await supabase.storage.from("walkthrough-assets").createSignedUrl(row.storage_path, 600);
    if (!signed.data?.signedUrl) throw new Error("Could not download the plan file.");
    const base = safeFileName(rows.length === 1 ? doc.name : (row.original_filename ?? "").replace(/\.[a-z0-9]{2,5}$/i, "") || `${doc.name} ${index + 1}`, "Walkthru plan");
    out.push({ url: signed.data.signedUrl, name: `${base}.${extensionOf(row)}` });
  }
  return out;
}

/**
 * Hands one plan file to the phone: on iPhone it is downloaded and the share
 * sheet offers Save to Files; on Android the system's downloader takes the
 * link (React Native's Android share sheet takes text only).
 */
export async function savePlanFile(file: PlanFile): Promise<void> {
  if (Platform.OS !== "ios" || !files.cacheDirectory) {
    await Linking.openURL(file.url);
    return;
  }
  const target = files.cacheDirectory + Date.now() + "-" + file.name;
  try {
    await files.downloadAsync(file.url, target);
    await Share.share({ url: target, title: file.name });
  } finally {
    await files.deleteAsync(target, { idempotent: true }).catch(() => {});
  }
}

export type DownloadNotice = (text: string) => void;

/** Several documents download one after another, as Survey's do. */
export async function downloadDocuments(
  docs: ReadonlyArray<{ id: string; name: string }>,
  notify: DownloadNotice,
  deps: { list?: typeof planFiles; save?: typeof savePlanFile } = {},
): Promise<{ done: number; failed: number }> {
  const list = deps.list ?? planFiles;
  const save = deps.save ?? savePlanFile;
  let done = 0;
  let failed = 0;
  for (const [index, doc] of docs.entries()) {
    if (docs.length > 1) notify(`Downloading ${index + 1} of ${docs.length}…`);
    try {
      for (const file of await list(doc)) await save(file);
      done += 1;
    } catch {
      failed += 1;
    }
  }
  if (failed) {
    notify(docs.length === 1
      ? `Couldn’t download ${docs[0]!.name}. Try again.`
      : `Couldn’t download ${failed} of ${docs.length} documents. Try again.`);
  } else if (docs.length > 1) {
    notify(`Downloaded ${done} documents`);
  }
  return { done, failed };
}
