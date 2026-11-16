// The plan pictures for a floor: the web app saves a JPEG of each page next to
// the PDF (floor_assets kind "raster": "first-page.jpg", then "page-<n>.jpg").
// The phone keeps copies under plans/<floorId>/ so the plan still shows offline.
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/lib/supabase";
import { pagesFor, type PlanPage, type RasterRow } from "./planPages";

const BUCKET = "walkthrough-assets";

function floorFolder(floorId: string) {
  return `${FileSystem.documentDirectory ?? ""}plans/${floorId}/`;
}

const PAGE_LIST = "pages.json";

async function cachedPages(floorId: string): Promise<PlanPage[]> {
  try {
    const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(floorFolder(floorId) + PAGE_LIST));
    return Array.isArray(parsed) ? (parsed as PlanPage[]) : [];
  } catch {
    return [];
  }
}

async function cachedPlan(floorId: string, page: number): Promise<string | null> {
  try {
    const folder = floorFolder(floorId);
    const names = await FileSystem.readDirectoryAsync(folder);
    const known = (await cachedPages(floorId)).find((entry) => entry.page === page);
    if (known) return names.includes(`${known.id}.jpg`) ? `${folder}${known.id}.jpg` : null;
    if (page !== 0) return null;
    // A copy saved before the phone kept a page list holds only the first page.
    const jpg = names.find((name) => name.endsWith(".jpg"));
    return jpg ? folder + jpg : null;
  } catch {
    return null;
  }
}

async function remotePages(floorId: string): Promise<PlanPage[]> {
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
    .limit(400);
  if (error) throw error;
  return pagesFor(
    (rows ?? []) as RasterRow[],
    (floor as { active_asset_id?: string | null } | null)?.active_asset_id ?? null,
  );
}

async function download(floorId: string, entry: PlanPage): Promise<string | null> {
  const folder = floorFolder(floorId);
  const target = `${folder}${entry.id}.jpg`;
  const info = await FileSystem.getInfoAsync(target);
  if (info.exists) return target;
  const { data: signed, error } = await supabase.storage.from(BUCKET).createSignedUrl(entry.storage_path, 600);
  if (error || !signed?.signedUrl) throw error ?? new Error("No link");
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const result = await FileSystem.downloadAsync(signed.signedUrl, target);
  if (result.status !== 200) {
    await FileSystem.deleteAsync(target, { idempotent: true });
    return null;
  }
  return target;
}

const listInFlight = new Map<string, Promise<PlanPage[]>>();

/**
 * The floor's pages, newest list from the server when there is signal, else
 * the list saved on this phone. Saves the list and drops pictures of older
 * drawings.
 */
function planPages(floorId: string): Promise<PlanPage[]> {
  const running = listInFlight.get(floorId);
  if (running) return running;
  const job = (async () => {
    try {
      const pages = await remotePages(floorId);
      if (pages.length === 0) return await cachedPages(floorId);
      const folder = floorFolder(floorId);
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
      await FileSystem.writeAsStringAsync(folder + PAGE_LIST, JSON.stringify(pages));
      const keep = new Set(pages.map((entry) => `${entry.id}.jpg`));
      for (const name of await FileSystem.readDirectoryAsync(folder)) {
        if (name !== PAGE_LIST && !keep.has(name)) await FileSystem.deleteAsync(folder + name, { idempotent: true });
      }
      return pages;
    } catch {
      return await cachedPages(floorId);
    }
  })().finally(() => listInFlight.delete(floorId));
  listInFlight.set(floorId, job);
  return job;
}

/** How many pages of this floor have a picture. 0 when none is known. */
export async function planPageCount(floorId: string): Promise<number> {
  const pages = await planPages(floorId);
  if (pages.length > 0) return pages[pages.length - 1].page + 1;
  return (await cachedPlan(floorId, 0)) ? 1 : 0;
}

const inFlight = new Map<string, Promise<string | null>>();

/** A local file:// address for one page of the floor's plan, or null if there is none. */
export function planImageUri(floorId: string, page = 0): Promise<string | null> {
  const key = `${floorId}:${page}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = loadPlan(floorId, page).finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

async function loadPlan(floorId: string, page: number): Promise<string | null> {
  try {
    const entry = (await planPages(floorId)).find((candidate) => candidate.page === page);
    if (!entry) return await cachedPlan(floorId, page);
    return (await download(floorId, entry)) ?? (await cachedPlan(floorId, page));
  } catch {
    return await cachedPlan(floorId, page);
  }
}

/** Brings every page down, one at a time, so the whole drawing works with no signal. */
export async function savePlanPagesForOffline(floorId: string): Promise<void> {
  for (const entry of await planPages(floorId)) {
    await planImageUri(floorId, entry.page).catch(() => null);
  }
}
