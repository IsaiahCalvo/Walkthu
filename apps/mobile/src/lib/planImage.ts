// The plan picture for a floor: the web app saves a JPEG of the plan's first
// page next to each PDF (floor_assets kind "raster"). The phone keeps a copy
// under plans/<floorId>/ so the plan still shows offline.
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/lib/supabase";

const BUCKET = "walkthrough-assets";

type RasterRow = {
  id: string;
  storage_path: string;
  source_asset_id: string | null;
  original_filename?: string | null;
};

// The web app also saves "page-<n>.jpg" for the later pages of a PDF. This
// picks the plan's first page, so those must never win.
function isLaterPage(row: RasterRow) {
  return /^page-\d+\.jpg$/.test(row.original_filename ?? "");
}

export function pickRaster(rows: readonly RasterRow[], activeAssetId: string | null): RasterRow | null {
  const firstPages = rows.filter((row) => !isLaterPage(row));
  if (firstPages.length === 0) return null;
  return (
    firstPages.find((row) => activeAssetId && row.source_asset_id === activeAssetId) ?? firstPages[0]
  );
}

function floorFolder(floorId: string) {
  return `${FileSystem.documentDirectory ?? ""}plans/${floorId}/`;
}

async function cachedPlan(floorId: string): Promise<string | null> {
  try {
    const folder = floorFolder(floorId);
    const names = await FileSystem.readDirectoryAsync(folder);
    const jpg = names.find((name) => name.endsWith(".jpg"));
    return jpg ? folder + jpg : null;
  } catch {
    return null;
  }
}

const inFlight = new Map<string, Promise<string | null>>();

/** A local file:// address for the floor's plan picture, or null if there is none. */
export function planImageUri(floorId: string): Promise<string | null> {
  const running = inFlight.get(floorId);
  if (running) return running;
  const job = loadPlan(floorId).finally(() => inFlight.delete(floorId));
  inFlight.set(floorId, job);
  return job;
}

async function loadPlan(floorId: string): Promise<string | null> {
  try {
    const { data: floor } = await supabase
      .from("floors")
      .select("active_asset_id")
      .eq("id", floorId)
      .maybeSingle();
    const { data: rows, error } = await supabase
      .from("floor_assets")
      .select("id,storage_path,source_asset_id,original_filename")
      .eq("floor_id", floorId)
      .eq("kind", "raster")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    const raster = pickRaster((rows ?? []) as RasterRow[], (floor as { active_asset_id?: string | null } | null)?.active_asset_id ?? null);
    if (!raster) return await cachedPlan(floorId);
    const folder = floorFolder(floorId);
    const target = `${folder}${raster.id}.jpg`;
    const info = await FileSystem.getInfoAsync(target);
    if (info.exists) return target;
    const { data: signed, error: signError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(raster.storage_path, 600);
    if (signError || !signed?.signedUrl) throw signError ?? new Error("No link");
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    const download = await FileSystem.downloadAsync(signed.signedUrl, target);
    if (download.status !== 200) {
      await FileSystem.deleteAsync(target, { idempotent: true });
      return await cachedPlan(floorId);
    }
    // Drop older pictures of this floor once the new one is in.
    for (const name of await FileSystem.readDirectoryAsync(folder)) {
      if (name !== `${raster.id}.jpg`) await FileSystem.deleteAsync(folder + name, { idempotent: true });
    }
    return target;
  } catch {
    return await cachedPlan(floorId);
  }
}
