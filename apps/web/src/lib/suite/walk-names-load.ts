import "server-only";

import { readCuePages } from "@/lib/transcript-cue-pages";
import type { createClient } from "@/utils/supabase/server";
import { broughtMediaId, broughtPage } from "./brought-media";
import type { WalkNames } from "./walk-names";
import type { WalkPackageGoneNode } from "./walk-package";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type NodeNames = {
  /** For a duplicated walk, the first walk's Node each one is a copy of. */
  copiedFrom: Map<string, string>;
  /** When each one was made; in a duplicated walk, when the first one was. */
  madeAt: Map<string, string>;
  goneNodes: WalkPackageGoneNode[];
};
export const NO_NODE_NAMES: NodeNames = { copiedFrom: new Map(), madeAt: new Map(), goneNodes: [] };

/** What tells a walk's copied devices apart. `first`: the walk this one is a duplicate of. */
export async function loadNodeNames(supabase: SupabaseServerClient, walkthroughId: string, first?: string | null, ownerId?: string): Promise<NodeNames> {
  const [copiedFrom, own, firstWalk] = await Promise.all([
    first ? loadFirstNodes(supabase, walkthroughId, ownerId) : new Map<string, string>(),
    loadNamedNodes(supabase, walkthroughId, ownerId),
    first ? loadNamedNodes(supabase, first, ownerId) : [],
  ]);
  const firstMadeAt = new Map(firstWalk.map((row) => [row.id, row.created_at]));
  const madeAt = new Map(own.flatMap((row) => {
    const at = firstMadeAt.get(copiedFrom.get(row.id) ?? "") ?? row.created_at;
    return at ? [[row.id, at] as const] : [];
  }));
  const copied = new Set(copiedFrom.values());
  // Those deleted here, and those the first walk lost before it was duplicated.
  const goneNodes = [...own, ...firstWalk.filter((row) => !copied.has(row.id))].flatMap((row) => row.deleted_at
    ? [{ id: row.id, suiteDeviceId: row.suite_device_id, copiedFrom: copiedFrom.get(row.id), createdAt: madeAt.get(row.id) ?? row.created_at, deletedAt: row.deleted_at }]
    : []);
  return { copiedFrom, madeAt, goneNodes };
}

/** For a duplicated walk, the first walk's node each one is a copy of. A database without the column has none kept. */
async function loadFirstNodes(supabase: SupabaseServerClient, walkthroughId: string, ownerId?: string): Promise<Map<string, string>> {
  const { data } = await readCuePages<{ id: string; copied_from: string }>((start, end) => {
    const query = supabase.from("nodes").select("id,copied_from")
      .eq("walkthrough_id", walkthroughId).not("copied_from", "is", null)
      .order("id").range(start, end);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  return new Map((data ?? []).map((row) => [row.id, row.copied_from]));
}

type NamedNodeRow = { id: string; suite_device_id: string | null; created_at: string | null; deleted_at: string | null };
/** A walk's devices with their shared ids, the deleted ones too. */
async function loadNamedNodes(supabase: SupabaseServerClient, walkthroughId: string, ownerId?: string): Promise<NamedNodeRow[]> {
  const { data } = await readCuePages<NamedNodeRow>((start, end) => {
    const query = supabase.from("nodes").select("id,suite_device_id,created_at,deleted_at")
      .eq("walkthrough_id", walkthroughId).not("suite_device_id", "is", null)
      .order("id").range(start, end);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  return data ?? [];
}

/**
 * A walk's names for the copy kept on a device. Only what isn't a thing's own id is
 * read, so most walks answer with next to nothing. `copies`: some of its devices
 * share an id. Null when the walk is not this person's to see.
 */
export async function loadWalkNames(supabase: SupabaseServerClient, walkthroughId: string, copies: boolean): Promise<WalkNames | null> {
  // All columns: a database from before `copied_from` has no such column to name.
  const [walk, floors, media, types] = await Promise.all([
    supabase.from("walkthroughs").select("*").eq("id", walkthroughId).is("deleted_at", null).maybeSingle(),
    supabase.from("floors").select("*").eq("walkthrough_id", walkthroughId).is("deleted_at", null),
    readCuePages<{ id: string; client_id: string }>((start, end) =>
      supabase.from("media_assets").select("id,client_id").eq("walkthrough_id", walkthroughId).is("deleted_at", null)
        .like("client_id", "job:%").order("id").range(start, end)),
    // A database without the library has no such column: the Categories then go by name.
    supabase.from("node_types").select("id,library_entry_id,nodes!inner(id)").not("library_entry_id", "is", null).is("deleted_at", null)
      .eq("nodes.walkthrough_id", walkthroughId).is("nodes.deleted_at", null).limit(1, { referencedTable: "nodes" }),
  ]);
  if (walk.error || floors.error || media.error) throw new Error("The walk's names could not be read.");
  if (!walk.data) return null;
  const first = (walk.data as { copied_from?: string | null }).copied_from ?? undefined;
  const [nodes, marks] = await Promise.all([
    first || copies ? loadNodeNames(supabase, walkthroughId, first) : NO_NODE_NAMES,
    first ? readCuePages<{ id: string; copied_from: string }>((start, end) =>
      supabase.from("annotations").select("id,copied_from").eq("walkthrough_id", walkthroughId).is("deleted_at", null)
        .not("copied_from", "is", null).order("id").range(start, end)) : { data: [], error: null },
  ]);
  if (marks.error) throw new Error("The walk's names could not be read.");
  const gone = new Set(nodes.goneNodes.map(({ id }) => id));
  return {
    copiedFrom: first,
    floors: Object.fromEntries(((floors.data ?? []) as { id: string; client_id?: string | null; copied_from?: string | null }[]).flatMap((floor) => {
      const clientId = broughtPage(floor.client_id) ? floor.client_id! : undefined;
      const copiedFrom = floor.copied_from ?? undefined;
      return clientId || copiedFrom ? [[floor.id, { clientId, copiedFrom }]] : [];
    })),
    nodes: Object.fromEntries([...nodes.madeAt].flatMap(([id, createdAt]) => gone.has(id) ? [] : [[id, { copiedFrom: nodes.copiedFrom.get(id), createdAt }]])),
    marks: Object.fromEntries((marks.data ?? []).map((row) => [row.id, row.copied_from])),
    media: Object.fromEntries((media.data ?? []).flatMap((row) => broughtMediaId(row.client_id) ? [[row.id, row.client_id]] : [])),
    categories: types.error ? {} : Object.fromEntries(((types.data ?? []) as { id: string; library_entry_id: string }[]).map((row) => [row.id, row.library_entry_id])),
    goneNodes: nodes.goneNodes,
  };
}
