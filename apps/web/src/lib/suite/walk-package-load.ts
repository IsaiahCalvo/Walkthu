import "server-only";

import { normalizeLayerState } from "@/lib/annotation-layers";
import { isFormValueRow, type FormValueRow } from "@/lib/form-values";
import { noteToPlainText } from "@/lib/node-list-export";
import { parsePageOrder } from "@/lib/page-order";
import { createStorageBlobReader, validStoragePath } from "@/lib/r2/r2-reads";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { mapNodes, type RawNode } from "@/lib/walkthrough-read-model/details-mappers";
import { loadSuiteFields, withSuiteFields } from "@/lib/walkthrough-read-model/suite-fields";
import type { createClient } from "@/utils/supabase/server";
import { namedByFirst, packageCategoryName, type WalkPackageMark } from "./walk-package";
import { activeAsset, type WalkPackageFloor, type WalkPackageZipInput } from "./walk-package-zip";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type PackageMediaRow = {
  id: string;
  node_id: string | null;
  kind: "photo" | "video" | "audio";
  captured_at_ms: number;
  storage_path: string;
  client_id?: string | null;
};

const BUCKET = "walkthrough-assets";
// The same floor read the viewer makes (details.ts); the explicit FK avoids
// PostgREST ambiguity when embedding floor assets.
const FLOOR_SELECT =
  "*,floor_assets!floor_assets_floor_id_fkey(id,kind,format,storage_path,original_filename,width,height,source_asset_id,deleted_at)";
const NODE_SELECT =
  "id,floor_id,node_type_id,title,page_index,x_pct,y_pct,updated_at,created_at,created_during_recording_id";

/**
 * Everything a walk's `.kvjob` file needs, read with the person's own client,
 * so RLS decides what they can send. Null when the walk is not theirs to see.
 */
export async function loadWalkPackageInput(
  supabase: SupabaseServerClient,
  walkthroughId: string,
  ownerId?: string,
): Promise<Omit<WalkPackageZipInput, "exportedAt"> | null> {
  const walkQuery = supabase
      .from("walkthroughs")
      // All of it: a database from before `copied_from` has no such column to name.
      .select("*")
      .eq("id", walkthroughId)
      .is("deleted_at", null);
  const floorsQuery = supabase
      .from("floors")
      .select(FLOOR_SELECT)
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("level_index");
  // Read in pages: Supabase cuts each answer at 1,000 rows without an error,
  // and a big walk's file would leave Nodes and photos out in silence.
  const readNodes = readCuePages<RawNode & { created_at?: string | null }>((start, end) => {
    const query = supabase
      .from("nodes")
      .select(NODE_SELECT)
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: true }).order("id").range(start, end);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  const readNotes = readCuePages<{ id: string; node_id: string; text: string }>((start, end) => {
    const query = supabase.from("notes").select("id,node_id,text")
      .eq("walkthrough_id", walkthroughId).is("deleted_at", null).not("node_id", "is", null)
      .order("updated_at", { ascending: true }).order("id").range(start, end);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  // The walk's own note: the one with no node and no floor (KAL-960).
  const walkNoteQuery = supabase.from("notes").select("text")
    .eq("walkthrough_id", walkthroughId).is("deleted_at", null).is("node_id", null).is("floor_id", null)
    .order("updated_at", { ascending: false });
  const readMedia = readCuePages<PackageMediaRow>((start, end) => {
    const query = supabase
      .from("media_assets")
      .select("id,node_id,client_id,kind,captured_at_ms,storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .in("kind", ["photo", "video", "audio"])
      .order("captured_at_ms", { ascending: true }).order("id").range(start, end);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  // Shared agent tokens use the service role. Scope every query and the
  // referenced Storage paths before allowing privileged reads.
  if (ownerId) {
    walkQuery.eq("owner_id", ownerId);
    floorsQuery.eq("owner_id", ownerId)
      .eq("floor_assets.owner_id", ownerId)
      .eq("floor_assets.walkthrough_id", walkthroughId);
    walkNoteQuery.eq("owner_id", ownerId);
  }
  const [walkResult, floorsResult, nodesResult, suite, mediaResult, notesResult, walkNoteResult] = await Promise.all([
    walkQuery.maybeSingle(), floorsQuery, readNodes,
    loadSuiteFields({ supabase, walkthroughId, ownerId }), readMedia, readNotes, walkNoteQuery,
  ]);
  const walk = walkResult.data as { id: string; name: string; address: string | null; page_order: unknown; annotation_layers: unknown; copied_from?: string | null } | null;
  if (walkResult.error || !walk) return null;
  if (floorsResult.error || nodesResult.error) {
    throw new Error("The walk's pages or nodes could not be read.");
  }
  if (notesResult.error) throw new Error("The walk's node notes could not be read.");
  const notesByNodeId = new Map<string, string[]>();
  for (const row of notesResult.data ?? []) {
    const note = noteToPlainText(row);
    if (!note) continue;
    const notes = notesByNodeId.get(row.node_id) ?? [];
    notes.push(note);
    notesByNodeId.set(row.node_id, notes);
  }
  const madeAt = new Map((nodesResult.data ?? []).map((row) => [row.id, row.created_at]));
  const nodes = withSuiteFields(mapNodes(nodesResult.data ?? [], new Map()), suite.nodeFields);
  // A device named after another node may be a copy of one that is gone.
  const named = Boolean(walk.copied_from) || nodes.some((node) => node.suiteDeviceId && node.suiteDeviceId !== node.id);
  const [categories, marks, formValues, firstNodes, everyNode, everyFirstNode] = await Promise.all([
    loadCategories(
      supabase,
      [...new Set(nodes.map((node) => node.nodeTypeId).filter((id): id is string => Boolean(id)))],
      ownerId,
    ),
    loadPackageMarks(supabase, walkthroughId, Boolean(walk.copied_from), ownerId),
    loadFormValues(supabase, walkthroughId),
    walk.copied_from ? loadFirstNodes(supabase, walkthroughId, ownerId) : new Map<string, string>(),
    named ? loadNamedNodes(supabase, walkthroughId, true, ownerId) : [],
    named && walk.copied_from ? loadNamedNodes(supabase, walk.copied_from, false, ownerId) : [],
  ]);
  const firstMadeAt = new Map(everyFirstNode.map((row) => [row.id, row.created_at]));
  const copied = new Set(firstNodes.values());
  // Those deleted here, and those the first walk lost before it was duplicated.
  const goneNodes = [...everyNode, ...everyFirstNode.filter((row) => row.deleted_at && !copied.has(row.id))].map((row) => {
    const copiedFrom = firstNodes.get(row.id);
    return { id: row.id, suiteDeviceId: row.suite_device_id, copiedFrom, createdAt: firstMadeAt.get(copiedFrom ?? "") ?? row.created_at, deletedAt: row.deleted_at! };
  });
  const floors = (floorsResult.data as WalkPackageFloor[] | null) ?? [];
  const mayRead = (storagePath: string) =>
    !ownerId || isOwnedPackageStoragePath(storagePath, ownerId, walkthroughId);
  const readBlob = createStorageBlobReader({
    bucket: supabase.storage.from(BUCKET),
    storagePaths: [
      ...floors.flatMap((floor) => activeAsset(floor)?.storage_path ?? []),
      ...(mediaResult.data ?? [])
        .flatMap((row) => (row.node_id ? [row.storage_path] : [])),
    ].filter(mayRead),
  });
  return {
    // A walk note that can't be read is left out; the drawings still travel.
    walk: {
      id: walk.id, name: walk.name, address: walk.address, copiedFrom: walk.copied_from,
      note: walkNoteResult.error ? null : noteToPlainText((walkNoteResult.data as { text: string }[] | null)?.[0]) || null,
    },
    floors,
    pageOrder: parsePageOrder(walk.page_order),
    nodes: nodes.map((node) => ({
      ...node, floorId: node.floor_id, nodeTypeId: node.nodeTypeId ?? null, copiedFrom: firstNodes.get(node.id),
      createdAt: firstMadeAt.get(firstNodes.get(node.id) ?? "") ?? madeAt.get(node.id),
      notes: notesByNodeId.get(node.id),
    })),
    goneNodes,
    categories,
    marks,
    layers: normalizeLayerState(walk.annotation_layers),
    formValues,
    pageLocations: suite.pageLocations,
    // A walk whose media can't be read still sends its pages and devices,
    // and the file says its photos, videos and recordings are missing.
    mediaUnreadable: Boolean(mediaResult.error),
    media: mediaResult.error
      ? []
      : (mediaResult.data ?? []).flatMap((row) => row.node_id ? [{
          id: row.id,
          nodeId: row.node_id,
          kind: row.kind,
          capturedAtMs: Number(row.captured_at_ms),
          storagePath: row.storage_path,
          clientId: row.client_id,
        }] : []),
    download: async (storagePath) => {
      if (!mayRead(storagePath)) return null;
      const { data, error } = await readBlob(storagePath);
      return error || !data ? null : new Uint8Array(await data.arrayBuffer());
    },
  };
}

async function loadPackageMarks(supabase: SupabaseServerClient, walkthroughId: string, copied: boolean, ownerId?: string) {
  const marks: (WalkPackageMark & { copied_from?: string | null })[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const query = supabase.from("annotations")
      .select(`id,floor_id,page_index,kind,stroke,created_at,deleted_at${copied ? ",copied_from" : ""}`)
      .eq("walkthrough_id", walkthroughId).is("deleted_at", null)
      .order("created_at").order("id").range(offset, offset + pageSize - 1);
    if (ownerId) query.eq("owner_id", ownerId);
    const { data, error } = await query;
    if (error) throw new Error("The walk's drawn marks could not be read.");
    const rows = (data ?? []) as unknown as typeof marks;
    marks.push(...rows);
    if (rows.length < pageSize) return namedByFirst(marks);
  }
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
/** A walk's devices with their shared ids, the deleted ones only or all of them. */
async function loadNamedNodes(supabase: SupabaseServerClient, walkthroughId: string, deleted: boolean, ownerId?: string): Promise<NamedNodeRow[]> {
  const { data } = await readCuePages<NamedNodeRow>((start, end) => {
    const query = supabase.from("nodes").select("id,suite_device_id,created_at,deleted_at")
      .eq("walkthrough_id", walkthroughId).not("suite_device_id", "is", null)
      .order("id").range(start, end);
    if (deleted) query.not("deleted_at", "is", null);
    return ownerId ? query.eq("owner_id", ownerId) : query;
  });
  return data ?? [];
}

/** What people typed into the walk's PDF forms. The walk itself is checked first (RLS, or its owner). */
async function loadFormValues(supabase: SupabaseServerClient, walkthroughId: string): Promise<FormValueRow[]> {
  const values: FormValueRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("pdf_form_values")
      .select("asset_id,field_id,field_name,field_type,value")
      .eq("walkthrough_id", walkthroughId)
      .order("asset_id").order("field_id").range(offset, offset + pageSize - 1);
    // A database without the table has nothing typed in it.
    if (error && /^(PGRST205|42P01)$/.test(error.code)) return [];
    if (error) throw new Error("What was typed into the walk's forms could not be read.");
    for (const row of data ?? []) {
      const value = { assetId: row.asset_id, fieldId: row.field_id, fieldName: row.field_name, fieldType: row.field_type, value: row.value };
      if (isFormValueRow(value)) values.push(value);
    }
    if ((data ?? []).length < pageSize) return values;
  }
}

/** Uses the same Category eligibility as the zip without reading file bytes. */
export async function loadUncategorizedPackageNodes(
  supabase: SupabaseServerClient,
  walkthroughId: string,
  ownerId?: string,
) {
  const limit = 100;
  const pageSize = 200;
  const nodes: { id: string; floorId: string; title: string | null }[] = [];
  let count = 0;
  for (let offset = 0; ; offset += pageSize) {
    const query = supabase.from("nodes").select("id,floor_id,title,node_type_id")
      .eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("id")
      .range(offset, offset + pageSize - 1);
    if (ownerId) query.eq("owner_id", ownerId);
    const { data, error } = await query;
    if (error) throw new Error("The walk's nodes could not be read.");
    const rows = data ?? [];
    const ids = [...new Set(rows.flatMap((row) => row.node_type_id ? [row.node_type_id as string] : []))];
    const categories = await loadCategories(supabase, ids, ownerId);
    const eligible = new Set(categories.filter(packageCategoryName).map((category) => category.id));
    for (const row of rows) {
      if (eligible.has(row.node_type_id)) continue;
      count++;
      if (nodes.length < limit) nodes.push({ id: row.id, floorId: row.floor_id, title: row.title });
    }
    if (rows.length < pageSize) return { count, nodes };
  }
}

/**
 * The Categories the nodes use, with their library id when the column is
 * there (KAL-593). The library id is read on its own, so a database without
 * the column still sends the Category by its name.
 */
async function loadCategories(
  supabase: SupabaseServerClient,
  ids: readonly string[],
  ownerId?: string,
): Promise<WalkPackageZipInput["categories"]> {
  if (!ids.length) return [];
  const names = supabase.from("node_types").select("id,name,color,fill_color,text_color,glyph").in("id", ids).is("deleted_at", null);
  const links = supabase.from("node_types").select("id,library_entry_id").in("id", ids);
  if (ownerId) {
    names.eq("owner_id", ownerId);
    links.eq("owner_id", ownerId);
  }
  const [named, linked] = await Promise.all([names, links]);
  if (named.error) throw new Error("The walk's Categories could not be read.");
  const entryIds = new Map(
    linked.error
      ? []
      : ((linked.data as { id: string; library_entry_id: string | null }[] | null) ?? []).map(
          (row) => [row.id, row.library_entry_id] as const,
        ),
  );
  type Row = { id: string; name: string; color: string | null; fill_color: string | null; text_color: string | null; glyph: string | null };
  return ((named.data as Row[] | null) ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    libraryEntryId: entryIds.get(row.id) ?? null,
    ...lookOf(row),
  }));
}

function lookOf(row: { color: string | null; fill_color: string | null; text_color: string | null; glyph: string | null }) {
  const look = {
    ...(row.color ? { color: row.color } : {}),
    ...(row.fill_color ? { fillColor: row.fill_color } : {}),
    ...(row.text_color ? { textColor: row.text_color } : {}),
    ...(row.glyph?.trim() ? { glyph: row.glyph.trim() } : {}),
  };
  return Object.keys(look).length ? { look } : {};
}

export function isOwnedPackageStoragePath(path: string, ownerId: string, walkthroughId: string) {
  try {
    const decoded = decodeURIComponent(path);
    return (path.startsWith(`${ownerId}/${walkthroughId}/`) ||
      path.startsWith(`${ownerId}/walkthroughs/${walkthroughId}/`)) &&
      validStoragePath(path) && validStoragePath(decoded) &&
      decoded.split("/").length === path.split("/").length;
  } catch {
    return false;
  }
}
