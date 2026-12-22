import { readCuePages } from "@/lib/transcript-cue-pages";
import type { createClient } from "@/utils/supabase/server";
import type { NodeRecord, PageLocationRecord } from "./types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type NodeSuiteFields = Pick<
  NodeRecord,
  "suiteDeviceId" | "building" | "wing" | "floorLabel" | "location"
>;

type RawNodeSuiteRow = {
  id: string;
  suite_device_id: string | null;
  building: string | null;
  wing: string | null;
  floor_label: string | null;
  location: string | null;
};

type RawPageLocationRow = {
  floor_id: string;
  page_index: number;
  building: string | null;
  wing: string | null;
  floor_label: string | null;
};

export type SuiteFields = {
  nodeFields: Record<string, NodeSuiteFields>;
  pageLocations: PageLocationRecord[];
};

/**
 * Suite fields (KAL-587) load in their own queries, only when the `suite`
 * flag is on, so a database without the columns never breaks the viewer.
 */
export async function loadSuiteFields({
  supabase,
  walkthroughId,
  ownerId,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
  ownerId?: string;
}): Promise<SuiteFields> {
  const nodes = readCuePages<RawNodeSuiteRow>((start, end) => {
    const query = supabase
      .from("nodes")
      .select("id,suite_device_id,building,wing,floor_label,location")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null);
    if (ownerId) query.eq("owner_id", ownerId);
    return query.order("id").range(start, end);
  });
  const pages = supabase
      .from("page_locations")
      .select("floor_id,page_index,building,wing,floor_label")
      .eq("walkthrough_id", walkthroughId);
  if (ownerId) pages.eq("owner_id", ownerId);
  const [nodesResult, pagesResult] = await Promise.all([nodes, pages]);
  if (nodesResult.error || pagesResult.error) {
    console.warn("[suite-fields] could not load suite fields", {
      walkthroughId,
      nodes: (nodesResult.error as { message?: string } | null)?.message ?? null,
      pages: pagesResult.error?.message ?? null,
    });
  }
  return mapSuiteFields(
    nodesResult.error ? [] : ((nodesResult.data as RawNodeSuiteRow[] | null) ?? []),
    pagesResult.error ? [] : ((pagesResult.data as RawPageLocationRow[] | null) ?? []),
  );
}

export function mapSuiteFields(
  nodeRows: readonly RawNodeSuiteRow[],
  pageRows: readonly RawPageLocationRow[],
): SuiteFields {
  const nodeFields: Record<string, NodeSuiteFields> = {};
  for (const row of nodeRows) {
    nodeFields[row.id] = {
      suiteDeviceId: row.suite_device_id ?? null,
      building: row.building ?? null,
      wing: row.wing ?? null,
      floorLabel: row.floor_label ?? null,
      location: row.location ?? null,
    };
  }
  return {
    nodeFields,
    pageLocations: pageRows.map((row) => ({
      floorId: row.floor_id,
      pageIndex: row.page_index,
      building: row.building ?? null,
      wing: row.wing ?? null,
      floorLabel: row.floor_label ?? null,
    })),
  };
}

export function withSuiteFields(
  nodes: readonly NodeRecord[],
  nodeFields: Record<string, NodeSuiteFields>,
): NodeRecord[] {
  return nodes.map((node) => {
    const fields = nodeFields[node.id];
    return fields ? { ...node, ...fields } : node;
  });
}
