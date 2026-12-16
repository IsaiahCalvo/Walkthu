// What Home shows beside each document (KAL-907 round 5), read the way
// Walkthru web's round 4 reads it (apps/web home-extras.ts): your own labels
// (walkthrough_labels), when you last opened it (walkthrough_opens), when it
// was made, its project, its plan pages and its plan file's size. Each part
// is read on its own and comes back empty when it fails, so a database
// without the round 4 tables only leaves those parts out.
import { supabase } from "@/lib/supabase";
import { NO_EXTRAS, sortedLabels, type HomeExtras } from "./homeLibrary";

type Row = Record<string, unknown>;
type Result = { data?: unknown; error?: unknown } | null | undefined;

const CHUNK = 100;
/** How long the size lookup may take before Home goes on without it. */
const SIZE_TIMEOUT_MS = 2500;
const SIZE_BATCH = 8;

function rowsOf(result: Result): Row[] {
  if (!result || result.error || !Array.isArray(result.data)) return [];
  return result.data.filter((row): row is Row => typeof row === "object" && row !== null);
}

function chunks<T>(list: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < list.length; at += size) out.push(list.slice(at, at + size));
  return out;
}

/** One read per chunk of ids; a failed chunk adds nothing. */
async function readChunks(ids: readonly string[], read: (ids: string[]) => PromiseLike<Result>): Promise<Row[]> {
  const parts = await Promise.all(chunks(ids).map((part) =>
    Promise.resolve().then(() => read(part)).then(rowsOf, () => [] as Row[])));
  return parts.flat();
}

export async function loadLabels(ids: readonly string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const rows = await readChunks(ids, (part) =>
    supabase.from("walkthrough_labels").select("walkthrough_id,label").in("walkthrough_id", part));
  for (const row of rows) {
    if (typeof row.walkthrough_id !== "string" || typeof row.label !== "string" || !row.label) continue;
    const list = found.get(row.walkthrough_id) ?? [];
    if (!list.some((label) => label.toLowerCase() === (row.label as string).toLowerCase())) list.push(row.label);
    found.set(row.walkthrough_id, list);
  }
  for (const [id, list] of found) found.set(id, sortedLabels(list));
  return found;
}

export async function loadOpenedAt(ids: readonly string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const rows = await readChunks(ids, (part) =>
    supabase.from("walkthrough_opens").select("walkthrough_id,opened_at").in("walkthrough_id", part));
  for (const row of rows) {
    if (typeof row.walkthrough_id === "string" && typeof row.opened_at === "string") found.set(row.walkthrough_id, row.opened_at);
  }
  return found;
}

export async function loadCreatedAt(ids: readonly string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const rows = await readChunks(ids, (part) =>
    supabase.from("walkthroughs").select("id,created_at").in("id", part));
  for (const row of rows) {
    if (typeof row.id === "string" && typeof row.created_at === "string") found.set(row.id, row.created_at);
  }
  return found;
}

/** Plan pages: a walkthrough's live floors (one per plan page). */
export async function loadPages(ids: readonly string[]): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  const rows = await readChunks(ids, (part) =>
    supabase.from("floors").select("walkthrough_id").in("walkthrough_id", part).is("deleted_at", null));
  for (const row of rows) {
    if (typeof row.walkthrough_id === "string") found.set(row.walkthrough_id, (found.get(row.walkthrough_id) ?? 0) + 1);
  }
  return found;
}

/** The first project each document was put in, among your projects (the
 * suite's projects live in the public schema, as on the web). */
export async function loadProjects(ids: readonly string[]): Promise<Map<string, { id: string; name: string }>> {
  const found = new Map<string, { id: string; name: string }>();
  if (typeof supabase.schema !== "function") return found;
  const db = supabase.schema("public");
  const links = await readChunks(ids, (part) =>
    db.from("project_walkthroughs").select("walkthrough_id,project_id,created_at").in("walkthrough_id", part).order("created_at"));
  const projectIds = [...new Set(links.flatMap((row) => typeof row.project_id === "string" ? [row.project_id] : []))];
  if (!projectIds.length) return found;
  const names = new Map<string, string>();
  for (const row of await readChunks(projectIds, (part) => db.rpc("plot_my_projects").in("project_id", part))) {
    if (typeof row.project_id === "string" && typeof row.name === "string") names.set(row.project_id, row.name);
  }
  for (const row of links) {
    if (typeof row.walkthrough_id !== "string" || typeof row.project_id !== "string") continue;
    const name = names.get(row.project_id);
    if (name && !found.has(row.walkthrough_id)) found.set(row.walkthrough_id, { id: row.project_id, name });
  }
  return found;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });
}

/** A document's size is its plan files' (each page's source PDF or picture),
 * as Survey's is its PDF's, read from Storage's own record of each file. */
export async function loadSizes(ids: readonly string[]): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  const rows = await readChunks(ids, (part) =>
    supabase.from("floor_assets").select("walkthrough_id,storage_path").in("walkthrough_id", part)
      .eq("kind", "source").is("deleted_at", null));
  const assets = rows.flatMap((row) => typeof row.walkthrough_id === "string" && typeof row.storage_path === "string" && row.storage_path
    ? [{ id: row.walkthrough_id, path: row.storage_path }] : []);
  if (!assets.length) return totals;
  const paths = [...new Set(assets.map(({ path }) => path))];
  const sizes = new Map<string, number>();
  const bucket = supabase.storage.from("walkthrough-assets");
  const readAll = async () => {
    for (const part of chunks(paths, SIZE_BATCH)) {
      await Promise.all(part.map(async (path) => {
        const info = await bucket.info(path).catch(() => null);
        const data = info && !info.error ? info.data as { size?: unknown; metadata?: { size?: unknown } } | null : null;
        const size = Number(data?.size ?? data?.metadata?.size);
        if (Number.isFinite(size) && size >= 0) sizes.set(path, size);
      }));
    }
  };
  await withTimeout(readAll(), SIZE_TIMEOUT_MS);
  for (const { id, path } of assets) {
    const size = sizes.get(path);
    if (size !== undefined) totals.set(id, (totals.get(id) ?? 0) + size);
  }
  return totals;
}

/** Every part at once; a part that fails is empty. */
export async function loadHomeExtras(ids: readonly string[]): Promise<HomeExtras> {
  const unique = [...new Set(ids)];
  if (!unique.length) return NO_EXTRAS;
  const quiet = <T,>(read: Promise<T>, empty: T) => read.catch(() => empty);
  const [labels, openedAt, createdAt, projects, pages, sizes] = await Promise.all([
    quiet(loadLabels(unique), new Map<string, string[]>()),
    quiet(loadOpenedAt(unique), new Map<string, string>()),
    quiet(loadCreatedAt(unique), new Map<string, string>()),
    quiet(loadProjects(unique), new Map<string, { id: string; name: string }>()),
    quiet(loadPages(unique), new Map<string, number>()),
    quiet(loadSizes(unique), new Map<string, number>()),
  ]);
  return { labels, openedAt, createdAt, projects, pages, sizes };
}

/** Puts labels on documents (your own rows, as on the web). Throws when the
 * write fails, so the caller can take the change back. */
export async function writeLabels(rows: ReadonlyArray<{ walkthrough_id: string; label: string }>): Promise<void> {
  if (!rows.length) return;
  const { error } = await supabase.from("walkthrough_labels")
    .upsert([...rows], { onConflict: "user_id,walkthrough_id,label", ignoreDuplicates: true });
  if (error) throw error;
}

export async function deleteLabel(walkthroughId: string, label: string): Promise<void> {
  const { error } = await supabase.from("walkthrough_labels").delete().eq("walkthrough_id", walkthroughId).eq("label", label);
  if (error) throw error;
}

/**
 * Last opened: written each time a document opens, through the one database
 * call that stamps the server's clock (mark_walkthrough_opened). A database
 * without it says no and nothing else changes. Returns the server's time.
 */
export async function markWalkthroughOpened(walkthroughId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("mark_walkthrough_opened", { p_walkthrough_id: walkthroughId });
    return !error && typeof data === "string" ? data : null;
  } catch {
    return null;
  }
}
