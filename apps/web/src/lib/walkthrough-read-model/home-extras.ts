import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { createClient } from "@/utils/supabase/server";
import { readHomeWalkthroughRows, type HomeWalkthroughRows } from "./home-walkthrough-rows";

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
  /**
   * Home's Shared by me (KAL-907 round 3): the owner's own documents someone
   * else can open. Read from the sharing Walkthru already keeps: an invite
   * (walkthrough_shares) not turned off, a live view-only link (share_links)
   * or guest edit link (walkthrough_guest_links), or a project the document
   * is in that has another member (project_collaborators). Each is read on
   * its own and left out if it fails, so a missing table only drops its part.
   */
  sharedByMe: Set<string>;
  /**
   * KAL-907 round 4, as Survey's document_tags and document_opens: this
   * person's own labels on each document and when they last opened it.
   * Both are per person (RLS: user_id = auth.uid()), so the reads need no
   * filter by user. Before the round 4 migration is applied the tables are
   * missing: the read fails quietly and both stay empty.
   */
  labels: Map<string, string[]>;
  openedAt: Map<string, string>;
};

/** How long the size lookup may take before Home goes on without it. */
const SIZE_TIMEOUT_MS = 1500;

export async function loadHomeExtras(
  supabase: Supabase,
  ids: string[],
  readSizes: (paths: string[]) => Promise<Map<string, number>> = readStorageSizes,
  /** Each document's owner, for Shared by me (none read without it). */
  owners?: ReadonlyMap<string, string>,
  walkthroughRows?: Promise<HomeWalkthroughRows>,
): Promise<HomeExtras> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return { createdAt: new Map(), projects: new Map(), projectIds: new Map(), sizes: new Map(), sharedByMe: new Set(), labels: new Map(), openedAt: new Map() };
  }
  // Both the Project column and Shared by me need it: one read for the two.
  const projectLinks = readProjectLinks(supabase, unique);
  const [createdAt, links, sizes, sharedByMe, labels, openedAt] = await Promise.all([
    loadCreatedAt(walkthroughRows ?? readHomeWalkthroughRows(supabase, unique)).catch(() => new Map<string, string>()),
    loadProjects(supabase, projectLinks).catch(() => ({ projects: new Map<string, { id: string; name: string }>(), projectIds: new Map<string, string[]>() })),
    loadSizes(supabase, unique, readSizes).catch(() => new Map<string, number>()),
    owners ? loadSharedByMe(supabase, unique, owners, undefined, projectLinks).catch(() => new Set<string>()) : Promise.resolve(new Set<string>()),
    loadLabels(supabase, unique).catch(() => new Map<string, string[]>()),
    loadOpenedAt(supabase, unique).catch(() => new Map<string, string>()),
  ]);
  return { createdAt, projects: links.projects, projectIds: links.projectIds, sizes, sharedByMe, labels, openedAt };
}

type Row = Record<string, unknown>;

function rowsOf(result: { data?: unknown; error?: unknown } | null | undefined): Row[] {
  if (!result || result.error || !Array.isArray(result.data)) return [];
  return result.data.filter((row): row is Row => typeof row === "object" && row !== null);
}

function liveAt(expiresAt: unknown, now: number) {
  if (expiresAt == null) return true;
  const at = typeof expiresAt === "string" ? Date.parse(expiresAt) : Number.NaN;
  return Number.isFinite(at) && at > now;
}

/**
 * Which of these documents someone besides their owner can open (see
 * HomeExtras.sharedByMe). The owner's own client reads every part (the rows
 * are theirs under RLS); a row someone else owns is never counted, as Shared
 * by me lists only your own documents.
 */
export async function loadSharedByMe(
  supabase: Supabase,
  ids: string[],
  owners: ReadonlyMap<string, string>,
  now = Date.now(),
  projectLinksRead: Promise<ProjectLinksRead> = readProjectLinks(supabase, ids),
): Promise<Set<string>> {
  const shared = new Set<string>();
  const mark = (id: unknown, other?: unknown) => {
    if (typeof id !== "string" || !owners.has(id)) return;
    if (typeof other === "string" && other === owners.get(id)) return;
    shared.add(id);
  };
  const quiet = <T,>(read: () => PromiseLike<T>) => Promise.resolve().then(read).catch(() => null);
  const [invites, viewLinks, guestLinks, projectLinks] = await Promise.all([
    quiet(() => supabase.from("walkthrough_shares")
      .select("walkthrough_id,invitee_user_id")
      .in("walkthrough_id", ids)
      .is("revoked_at", null)),
    quiet(() => supabase.from("share_links")
      .select("walkthrough_id,expires_at")
      .in("walkthrough_id", ids)
      .is("revoked_at", null)),
    quiet(() => supabase.from("walkthrough_guest_links")
      .select("walkthrough_id,expires_at")
      .in("walkthrough_id", ids)
      .is("revoked_at", null)),
    projectLinksRead,
  ]);
  for (const row of rowsOf(invites)) mark(row.walkthrough_id, row.invitee_user_id);
  for (const row of rowsOf(viewLinks)) if (liveAt(row.expires_at, now)) mark(row.walkthrough_id);
  for (const row of rowsOf(guestLinks)) if (liveAt(row.expires_at, now)) mark(row.walkthrough_id);

  const links = rowsOf(projectLinks).flatMap((row) =>
    typeof row.walkthrough_id === "string" && typeof row.project_id === "string" && !shared.has(row.walkthrough_id)
      ? [{ walkthroughId: row.walkthrough_id, projectId: row.project_id }]
      : []);
  if (links.length && typeof supabase.schema === "function") {
    const members = await quiet(() => supabase.schema("public").from("project_collaborators")
      .select("project_id,user_id,status")
      .in("project_id", [...new Set(links.map(({ projectId }) => projectId))])
      .in("status", ["active", "pending"]));
    const people = new Map<string, Set<string | null>>();
    for (const row of rowsOf(members)) {
      if (typeof row.project_id !== "string") continue;
      const set = people.get(row.project_id) ?? new Set<string | null>();
      set.add(typeof row.user_id === "string" ? row.user_id : null);
      people.set(row.project_id, set);
    }
    for (const { walkthroughId, projectId } of links) {
      const owner = owners.get(walkthroughId);
      // A pending invite with no account yet (null) is someone else too.
      if ([...(people.get(projectId) ?? [])].some((person) => person !== owner)) shared.add(walkthroughId);
    }
  }
  return shared;
}

/** This person's labels on each document, a to z (walkthrough_labels). */
export async function loadLabels(supabase: Supabase, ids: string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const { data, error } = await supabase
    .from("walkthrough_labels")
    .select("walkthrough_id,label")
    .in("walkthrough_id", ids);
  if (error || !Array.isArray(data)) return found;
  for (const raw of data as { walkthrough_id?: unknown; label?: unknown }[]) {
    if (typeof raw?.walkthrough_id !== "string" || typeof raw.label !== "string" || !raw.label) continue;
    const list = found.get(raw.walkthrough_id) ?? [];
    if (!list.some((label) => label.toLowerCase() === (raw.label as string).toLowerCase())) list.push(raw.label);
    found.set(raw.walkthrough_id, list);
  }
  for (const [id, list] of found) {
    found.set(id, list.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })));
  }
  return found;
}

/** When this person last opened each document (walkthrough_opens). */
export async function loadOpenedAt(supabase: Supabase, ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const { data, error } = await supabase
    .from("walkthrough_opens")
    .select("walkthrough_id,opened_at")
    .in("walkthrough_id", ids);
  if (error || !Array.isArray(data)) return found;
  for (const raw of data as { walkthrough_id?: unknown; opened_at?: unknown }[]) {
    if (typeof raw?.walkthrough_id === "string" && typeof raw.opened_at === "string") {
      found.set(raw.walkthrough_id, raw.opened_at);
    }
  }
  return found;
}

async function loadCreatedAt(walkthroughRows: Promise<HomeWalkthroughRows>) {
  const found = new Map<string, string>();
  const { data, error } = await walkthroughRows;
  if (error || !Array.isArray(data)) return found;
  for (const raw of data as { id?: unknown; created_at?: unknown }[]) {
    if (typeof raw?.id === "string" && typeof raw.created_at === "string") {
      found.set(raw.id, raw.created_at);
    }
  }
  return found;
}

type ProjectLinksRead = { data: unknown; error: unknown } | null;

/** Which projects each document is in, first put first. Null when it can't
 * be read; the standalone database has no projects. */
async function readProjectLinks(supabase: Supabase, ids: string[]): Promise<ProjectLinksRead> {
  if (typeof supabase.schema !== "function") return null;
  try {
    const { data, error } = await supabase.schema("public")
      .from("project_walkthroughs")
      .select("walkthrough_id,project_id,created_at")
      .in("walkthrough_id", ids)
      .order("created_at");
    return { data, error };
  } catch {
    return null;
  }
}

/** The first project each document was put in, among the projects this
 * person belongs to, and every one of them (a document can be in several).
 * The standalone database has no projects: none then. */
async function loadProjects(supabase: Supabase, projectLinks: Promise<ProjectLinksRead>) {
  const found = new Map<string, { id: string; name: string }>();
  const all = new Map<string, string[]>();
  const result = { projects: found, projectIds: all };
  const links = await projectLinks;
  if (!links || links.error || !Array.isArray(links.data) || links.data.length === 0) return result;
  const rows = links.data as { walkthrough_id?: unknown; project_id?: unknown }[];
  const projectIds = [...new Set(rows.flatMap((row) =>
    typeof row.project_id === "string" ? [row.project_id] : []))];
  const members = await supabase.schema("public").rpc("plot_my_projects").in("project_id", projectIds);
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
