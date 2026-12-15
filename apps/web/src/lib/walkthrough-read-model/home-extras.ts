import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { createClient } from "@/utils/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * What Home's list shows beside a document's name, as Survey's Documents
 * list does (KAL-907): the project it sits in, its file's size and when it
 * was made. Each part is looked up on its own and left out if it fails, so a
 * missing table or an old database only empties a column.
 */
export type HomeExtras = {
  createdAt: Map<string, string>;
  projects: Map<string, { id: string; name: string }>;
  /** Every project of this person's each document is in, first put first. */
  projectIds: Map<string, string[]>;
  sizes: Map<string, number>;
};

/** How long the size lookup may take before Home goes on without it. */
const SIZE_TIMEOUT_MS = 1500;

export async function loadHomeExtras(
  supabase: Supabase,
  ids: string[],
  readSizes: (paths: string[]) => Promise<Map<string, number>> = readStorageSizes,
): Promise<HomeExtras> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return { createdAt: new Map(), projects: new Map(), projectIds: new Map(), sizes: new Map() };
  }
  const [createdAt, links, sizes] = await Promise.all([
    loadCreatedAt(supabase, unique).catch(() => new Map<string, string>()),
    loadProjects(supabase, unique).catch(() => ({ projects: new Map<string, { id: string; name: string }>(), projectIds: new Map<string, string[]>() })),
    loadSizes(supabase, unique, readSizes).catch(() => new Map<string, number>()),
  ]);
  return { createdAt, projects: links.projects, projectIds: links.projectIds, sizes };
}

async function loadCreatedAt(supabase: Supabase, ids: string[]) {
  const found = new Map<string, string>();
  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id,created_at")
    .in("id", ids)
    .is("deleted_at", null);
  if (error || !Array.isArray(data)) return found;
  for (const raw of data as { id?: unknown; created_at?: unknown }[]) {
    if (typeof raw?.id === "string" && typeof raw.created_at === "string") {
      found.set(raw.id, raw.created_at);
    }
  }
  return found;
}

/** The first project each document was put in, among the projects this
 * person belongs to, and every one of them (a document can be in several).
 * The standalone database has no projects: none then. */
async function loadProjects(supabase: Supabase, ids: string[]) {
  const found = new Map<string, { id: string; name: string }>();
  const all = new Map<string, string[]>();
  const result = { projects: found, projectIds: all };
  if (typeof supabase.schema !== "function") return result;
  const db = supabase.schema("public");
  const links = await db
    .from("project_walkthroughs")
    .select("walkthrough_id,project_id,created_at")
    .in("walkthrough_id", ids)
    .order("created_at");
  if (links.error || !Array.isArray(links.data) || links.data.length === 0) return result;
  const rows = links.data as { walkthrough_id?: unknown; project_id?: unknown }[];
  const projectIds = [...new Set(rows.flatMap((row) =>
    typeof row.project_id === "string" ? [row.project_id] : []))];
  const members = await db.rpc("plot_my_projects").in("project_id", projectIds);
  if (members.error || !Array.isArray(members.data)) return result;
  const names = new Map<string, string>();
  for (const raw of members.data as { project_id?: unknown; name?: unknown }[]) {
    if (typeof raw?.project_id === "string" && typeof raw.name === "string") {
      names.set(raw.project_id, raw.name);
    }
  }
  for (const row of rows) {
    if (typeof row.walkthrough_id !== "string" || typeof row.project_id !== "string") continue;
    const name = names.get(row.project_id);
    if (!name) continue;
    const list = all.get(row.walkthrough_id) ?? [];
    if (!list.includes(row.project_id)) all.set(row.walkthrough_id, [...list, row.project_id]);
    if (!found.has(row.walkthrough_id)) found.set(row.walkthrough_id, { id: row.project_id, name });
  }
  return result;
}

/** A document's size is its plan files' (each page's source PDF or picture),
 * as Survey's is its PDF's. */
async function loadSizes(
  supabase: Supabase,
  ids: string[],
  readSizes: (paths: string[]) => Promise<Map<string, number>>,
) {
  const totals = new Map<string, number>();
  const { data, error } = await supabase
    .from("floor_assets")
    .select("walkthrough_id,storage_path")
    .in("walkthrough_id", ids)
    .eq("kind", "source")
    .is("deleted_at", null);
  if (error || !Array.isArray(data) || data.length === 0) return totals;
  const assets = (data as { walkthrough_id?: unknown; storage_path?: unknown }[]).flatMap((row) =>
    typeof row?.walkthrough_id === "string" && typeof row.storage_path === "string" && row.storage_path
      ? [{ walkthroughId: row.walkthrough_id, path: row.storage_path }]
      : []);
  if (assets.length === 0) return totals;
  const sizes = await withTimeout(readSizes([...new Set(assets.map(({ path }) => path))]), SIZE_TIMEOUT_MS);
  if (!sizes) return totals;
  for (const { walkthroughId, path } of assets) {
    const size = sizes.get(path);
    if (size === undefined) continue;
    totals.set(walkthroughId, (totals.get(walkthroughId) ?? 0) + size);
  }
  return totals;
}

/**
 * File sizes from Storage's own record (the same read the R2 copies make).
 * The paths come from rows this person's own client could read, so the
 * service role only reads the sizes of files they may already open.
 */
async function readStorageSizes(paths: string[]): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  if (paths.length === 0) return sizes;
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return sizes;
  }
  const { data, error } = await admin.rpc("r2_read_status", { p_paths: paths });
  if (error || !Array.isArray(data)) return sizes;
  for (const raw of data as { path?: unknown; storage_size?: unknown }[]) {
    const size = typeof raw?.storage_size === "string" ? Number(raw.storage_size) : raw?.storage_size;
    if (typeof raw?.path === "string" && typeof size === "number" && Number.isFinite(size) && size >= 0) {
      sizes.set(raw.path, size);
    }
  }
  return sizes;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
