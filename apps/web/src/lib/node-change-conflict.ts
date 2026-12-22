// Offline Node changes checked against newer work from another device (#610).
// Kept out of the "use server" action file, which may only export actions.

/** A Node's spot, as the offline outbox compares it. */
export type NodePlace = {
  pageIndex?: number;
  xPct?: number;
  yPct?: number;
  floorId?: string;
};

/** What a device last saw of a Node before changing it. */
export type NodeBefore = NodePlace & { title?: string };

export const NODE_NOT_FOUND_REASON = "Node not found.";
export const NODE_RENAMED_ELSEWHERE_REASON =
  "This Node's Tag was changed on another device, so yours wasn't saved.";
export const NODE_MOVED_ELSEWHERE_REASON =
  "This Node was moved on another device, so your move wasn't saved.";
export const NODE_CHANGED_SINCE_DELETE_REASON =
  "This Node changed after you deleted it offline, so it was kept.";

/** A Tag as the server keeps it. */
export function savedNodeTitle(title: string | null | undefined): string {
  return title?.trim() || "Untitled node";
}

/** True when the Node's spot is not the one the device expected. */
export function nodeMovedSince(
  expected: NodePlace,
  current: { page_index: number; x_pct: number; y_pct: number; floor_id: string },
): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9;
  if (expected.pageIndex !== undefined && expected.pageIndex !== current.page_index) return true;
  if (expected.floorId !== undefined && expected.floorId !== current.floor_id) return true;
  if (expected.xPct !== undefined && !near(expected.xPct, Number(current.x_pct))) return true;
  if (expected.yPct !== undefined && !near(expected.yPct, Number(current.y_pct))) return true;
  return false;
}
