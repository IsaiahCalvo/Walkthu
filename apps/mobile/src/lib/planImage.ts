// The plan pictures for a floor: the web app saves a JPEG of each page next to
// the PDF (floor_assets kind "raster": "first-page.jpg", then "page-<n>.jpg").
// The phone keeps copies under plans/<floorId>/ so the plan still shows offline.
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/lib/supabase";
import { pageIsPhoto, pagesFor, planCacheFilename, type PlanPage, type RasterRow } from "./planPages";

const BUCKET = "walkthrough-assets";

function floorFolder(floorId: string) {
  return `${FileSystem.documentDirectory ?? ""}plans/${floorId}/`;
}

const PAGE_LIST = "pages.json";
const LAST_GOOD_PAGE_LIST = "last-good-pages.json";

async function cachedPages(floorId: string, filename = PAGE_LIST): Promise<PlanPage[]> {
  try {
    const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(floorFolder(floorId) + filename));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is PlanPage =>
      typeof entry?.id === "string" && typeof entry.storage_path === "string"
      && Number.isInteger(entry.page) && entry.page >= 0 && entry.page < 9999
      && (entry.updated_at == null || typeof entry.updated_at === "string")
    ).sort((a, b) => a.page - b.page);
  } catch {
    return [];
  }
}

async function cachedPlan(floorId: string, page: number): Promise<string | null> {
  try {
    const folder = floorFolder(floorId);
    const names = await FileSystem.readDirectoryAsync(folder);
    const known = (await cachedPages(floorId)).find((entry) => entry.page === page);
    const fallback = (await cachedPages(floorId, LAST_GOOD_PAGE_LIST)).find((entry) => entry.page === page);
    for (const entry of [known, fallback]) {
      if (!entry) continue;
      const filename = planCacheFilename(entry);
      if (names.includes(filename)) return folder + filename;
    }
    if (known) return null;
    if (page !== 0) return null;
    // A copy saved before the phone kept a page list holds only the first page.
    if (names.includes(PAGE_LIST) || names.includes(LAST_GOOD_PAGE_LIST)) return null;
    const jpgs = names.filter((name) => name.endsWith(".jpg"));
    return jpgs.length === 1 ? folder + jpgs[0] : null;
  } catch {
    return null;
  }
}

async function remotePages(floorId: string): Promise<PlanPage[]> {
  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("active_asset_id")
    .eq("id", floorId)
    .maybeSingle();
  if (floorError) throw floorError;
  const activeId = floor?.active_asset_id ?? null;
  const rows: RasterRow[] = [];
  const seen = new Set<string>();
  const batchSize = 400;
  let total: number | null = null;
  // Select the current drawing before paging. Older revisions can have newer
  // previews. A partial or shifting index must never replace the offline one.
  for (;;) {
    const query = supabase.from("floor_assets")
      .select("id,storage_path,source_asset_id,original_filename,updated_at", { count: "exact" })
      .eq("floor_id", floorId)
      .eq("kind", "raster")
      .is("deleted_at", null);
    if (activeId) query.eq("source_asset_id", activeId);
    const { data, count, error } = await query
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(rows.length, rows.length + batchSize - 1);
    if (error) throw error;
    if (total !== null && total !== count) throw new Error("Plan changed while loading");
    total = count ?? null;
    for (const row of data ?? []) {
      if (seen.has(row.id)) throw new Error("Plan changed while loading");
      seen.add(row.id);
      rows.push(row);
    }
    if (total === null ? (data?.length ?? 0) < batchSize : rows.length === total) break;
    if (!data?.length || (total !== null && rows.length > total)) throw new Error("Incomplete plan index");
  }
  const pages = pagesFor(activeId ? rows.filter(row => row.source_asset_id === activeId) : rows, activeId);
  if (!activeId || pages.length) return pages;
  const { data: source, error: sourceError } = await supabase.from("floor_assets")
    .select("id, storage_path, format, updated_at")
    .eq("id", activeId).eq("floor_id", floorId).is("deleted_at", null).maybeSingle();
  if (sourceError) throw sourceError;
  return source && ["png", "jpg", "jpeg", "webp"].includes(source.format)
    ? [{ id: source.id, storage_path: source.storage_path, updated_at: source.updated_at, page: 0, photo: true }]
    : pages;
}

async function download(floorId: string, entry: PlanPage): Promise<string | null> {
  const folder = floorFolder(floorId);
  const target = folder + planCacheFilename(entry);
  const info = await FileSystem.getInfoAsync(target);
  if (info.exists) return target;
  const { data: signed, error } = await supabase.storage.from(BUCKET).createSignedUrl(entry.storage_path, 600);
  if (error || !signed?.signedUrl) throw error ?? new Error("No link");
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const temporary = target + ".download";
  try {
    // Loading the visible plan should use the active app session. iOS can
    // fail to start the legacy background request even when the URL is valid.
    const result = await FileSystem.downloadAsync(signed.signedUrl, temporary, {
      sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    });
    if (result.status !== 200) return null;
    await FileSystem.moveAsync({ from: temporary, to: target });
    return target;
  } finally {
    await FileSystem.deleteAsync(temporary, { idempotent: true });
  }
}

const listInFlight = new Map<string, Promise<PlanPage[]>>();

/**
 * The floor's pages, newest list from the server when there is signal, else
 * the list saved on this phone. Saves the list and drops pictures of older
 * drawings.
 */
async function offlineIndex(floorId: string) {
  const current = await cachedPages(floorId);
  return current.length ? current : cachedPages(floorId, LAST_GOOD_PAGE_LIST);
}

function planPages(floorId: string): Promise<PlanPage[]> {
  const running = listInFlight.get(floorId);
  if (running) return running;
  const job = (async () => {
    try {
      const pages = await remotePages(floorId);
      if (pages.length === 0) return await offlineIndex(floorId);
      const folder = floorFolder(floorId);
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
      const previous = await cachedPages(floorId);
      const names = await FileSystem.readDirectoryAsync(folder);
      const fallback = new Map((await cachedPages(floorId, LAST_GOOD_PAGE_LIST)).map((entry) => [entry.page, entry]));
      for (const entry of previous) {
        if (names.includes(planCacheFilename(entry))) fallback.set(entry.page, entry);
      }
      await FileSystem.writeAsStringAsync(folder + LAST_GOOD_PAGE_LIST, JSON.stringify([...fallback.values()]));
      await FileSystem.writeAsStringAsync(folder + PAGE_LIST, JSON.stringify(pages));
      const keep = new Set([...pages, ...fallback.values()].map(planCacheFilename));
      for (const name of names) {
        if (name.endsWith(".jpg") && !keep.has(name)) await FileSystem.deleteAsync(folder + name, { idempotent: true });
      }
      return pages;
    } catch {
      return await offlineIndex(floorId);
    }
  })().finally(() => listInFlight.delete(floorId));
  listInFlight.set(floorId, job);
  return job;
}

/**
 * Whether the floor's plan is a picture rather than a PDF, or null while no
 * page of it is known. Survey's Dark pages and Thin PDF lines change PDF
 * pages only, as on the web. A list saved before the phone noted the `photo`
 * flag is read from where its pictures sit in Storage (pageIsPhoto).
 */
export async function planIsPhoto(floorId: string): Promise<boolean | null> {
  const pages = await planPages(floorId);
  return pages.length ? pages.some(pageIsPhoto) : null;
}

/** How many pages of this floor have a picture. 0 when none is known. */
export async function planPageCount(floorId: string): Promise<number> {
  const pages = await planPages(floorId);
  if (pages.length > 0) return pages[pages.length - 1].page + 1;
  return (await cachedPlan(floorId, 0)) ? 1 : 0;
}

const inFlight = new Map<string, Promise<string | null>>();

/** A local file:// address for one page of the floor's plan, or null if there is none. */
export async function planImageUri(floorId: string, page = 0): Promise<string | null> {
  const entry = (await planPages(floorId)).find(candidate => candidate.page === page);
  return entry ? loadPlan(floorId, entry) : cachedPlan(floorId, page);
}

function loadPlan(floorId: string, entry: PlanPage): Promise<string | null> {
  const key = `${floorId}:${planCacheFilename(entry)}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = download(floorId, entry)
    .catch(() => null)
    .then(uri => uri ?? cachedPlan(floorId, entry.page))
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

/** Brings every page down, one at a time, so the whole drawing works with no signal. */
export async function savePlanPagesForOffline(floorId: string) {
  const pages = await planPages(floorId);
  if (!pages.length) {
    const local = await cachedPlan(floorId, 0);
    return { cached: local ? 1 : 0, total: local ? 1 : 0 };
  }
  let cached = 0;
  for (const entry of pages) {
    const uri = await loadPlan(floorId, entry);
    if (uri === floorFolder(floorId) + planCacheFilename(entry)) cached += 1;
  }
  return { cached, total: pages[pages.length - 1].page + 1 };
}
