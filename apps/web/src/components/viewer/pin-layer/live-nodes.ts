import type { NodeRecord } from "@/lib/walkthroughs";
import type { PinLayerState } from "./pin-state";

// Nodes other people place, move, rename or delete show on an open walk
// without a reload (#827). use-live-nodes.ts reads the changed rows; this is
// how they land on what this person sees.

export type LiveNode = { node: NodeRecord; deleted: boolean };

export type LiveNodeRow = {
  id: string;
  floor_id: string;
  node_type_id: string | null;
  title: string;
  page_index: number | null;
  x_pct: number | string | null;
  y_pct: number | string | null;
  updated_at: string;
  deleted_at: string | null;
  client_id: string | null;
  created_during_recording_id: string | null;
  suite_device_id: string | null;
  building: string | null;
  wing: string | null;
  floor_label: string | null;
  location: string | null;
};

export const LIVE_NODE_COLUMNS =
  "id,floor_id,node_type_id,title,page_index,x_pct,y_pct,updated_at,deleted_at,client_id,created_during_recording_id,suite_device_id,building,wing,floor_label,location";

const share = (value: number | string | null) => Math.max(0, Math.min(1, Number(value ?? 0) || 0));

export function liveNodeFromRow(row: LiveNodeRow): LiveNode {
  return {
    deleted: row.deleted_at !== null,
    node: {
      id: row.id,
      floor_id: row.floor_id,
      nodeTypeId: row.node_type_id,
      title: row.title,
      pageIndex: Math.max(0, Math.trunc(Number(row.page_index ?? 0)) || 0),
      xPct: share(row.x_pct),
      yPct: share(row.y_pct),
      updated_at: row.updated_at,
      created_during_recording_id: row.created_during_recording_id,
      suiteDeviceId: row.suite_device_id,
      building: row.building,
      wing: row.wing,
      floorLabel: row.floor_label,
      location: row.location,
    },
  };
}

/** The walk as it was opened, with the rows that changed since. */
export function withLiveNodes(
  nodes: readonly NodeRecord[],
  live: ReadonlyMap<string, LiveNode>,
): readonly NodeRecord[] {
  if (live.size === 0) return nodes;
  const known = new Set(nodes.map((node) => node.id));
  const merged = nodes.flatMap((node) => {
    const now = live.get(node.id);
    // The walk may have been read again since: the newer of the two shows.
    if (!now || Date.parse(node.updated_at) > Date.parse(now.node.updated_at)) return [node];
    // The recording's start time comes with the walk only, so it stays.
    return now.deleted ? [] : [{ ...node, ...now.node }];
  });
  for (const { node, deleted } of live.values()) if (!deleted && !known.has(node.id)) merged.push(node);
  return merged;
}

type LiveState = Pick<
  PinLayerState,
  | "liveNodes"
  | "optimisticNodes"
  | "optimisticPositions"
  | "optimisticTitles"
  | "optimisticNodeTypeIds"
  | "openPopupIds"
  | "selectedPinId"
  | "selectedPinIds"
  | "sidebarPinId"
  | "deleteDialogPinId"
  | "audioModalPinId"
>;

// The database keeps five decimals of a spot.
const sameSpot = (a: number, b: number) => Math.abs(a - b) < 0.00002;

/**
 * Takes in rows read from the database. This person's own change covers the
 * row until the database has it: only then does the cover come off, so an
 * older answer never pulls a Node back, and the next person's change shows.
 */
export function applyLiveNodes<S extends LiveState>(state: S, rows: readonly LiveNode[]): S {
  const liveNodes = new Map(state.liveNodes);
  const positions = new Map(state.optimisticPositions);
  const titles = new Map(state.optimisticTitles);
  const types = new Map(state.optimisticNodeTypeIds);
  const optimisticNodes = new Map(state.optimisticNodes);
  const gone = new Set<string>();
  let changed = false;
  for (const row of rows) {
    const { node, deleted } = row;
    const before = liveNodes.get(node.id);
    // Two reads can cross: the older one never wins.
    if (before && Date.parse(before.node.updated_at) > Date.parse(node.updated_at)) continue;
    changed = true;
    // The spot in the recording comes with the drop or the walk, not this read.
    const droppedAtMs = optimisticNodes.get(node.id)?.droppedAtMs ?? before?.node.droppedAtMs;
    liveNodes.set(node.id, droppedAtMs == null ? row : { ...row, node: { ...node, droppedAtMs } });
    // A Node placed on this page now has its row.
    optimisticNodes.delete(node.id);
    if (deleted) {
      gone.add(node.id);
      continue;
    }
    const spot = positions.get(node.id);
    if (spot && sameSpot(spot.xPct, node.xPct) && sameSpot(spot.yPct, node.yPct)) positions.delete(node.id);
    if (titles.get(node.id)?.trim() === node.title.trim()) titles.delete(node.id);
    if (types.has(node.id) && (types.get(node.id) ?? null) === (node.nodeTypeId ?? null)) types.delete(node.id);
  }
  if (!changed) return state;
  const keep = (id: string | null) => (id !== null && gone.has(id) ? null : id);
  const without = (ids: ReadonlySet<string>) =>
    [...ids].some((id) => gone.has(id)) ? new Set([...ids].filter((id) => !gone.has(id))) : ids;
  return {
    ...state,
    liveNodes,
    optimisticNodes,
    optimisticPositions: positions,
    optimisticTitles: titles,
    optimisticNodeTypeIds: types,
    openPopupIds: without(state.openPopupIds),
    selectedPinIds: without(state.selectedPinIds),
    selectedPinId: keep(state.selectedPinId),
    sidebarPinId: keep(state.sidebarPinId),
    deleteDialogPinId: keep(state.deleteDialogPinId),
    audioModalPinId: keep(state.audioModalPinId),
  };
}
