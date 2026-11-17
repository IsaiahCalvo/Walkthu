import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";

export type NodeListRow = {
  node: LocalNode;
  category: LocalNodeType | null;
  /** Page number as people count it, from 1. */
  page: number;
};

/** Compares Tags the way people count: runs of digits as numbers, case ignored. */
export function compareTags(a: string, b: string) {
  const split = (value: string) => value.toLowerCase().match(/\d+|\D+/g) ?? [];
  const left = split(a);
  const right = split(b);
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    const x = left[i];
    const y = right[i];
    if (x === y) continue;
    const bothNumbers = /^\d/.test(x) && /^\d/.test(y);
    if (bothNumbers && Number(x) !== Number(y)) return Number(x) - Number(y);
    return x < y ? -1 : 1;
  }
  return left.length - right.length;
}

/**
 * Every Node on the walkthrough's plan, for the phone's Nodes list. Nodes on
 * another floor are left out: the phone shows one floor and could not go there.
 * Rows sort by page, then by Tag the way people count ("Node 2" before "Node 10").
 * The search matches the Tag, the Category name or the Location.
 */
export function nodeListRows(
  nodes: readonly LocalNode[],
  nodeTypes: readonly LocalNodeType[],
  floorId: string | null,
  search = "",
  /** "all", null for Nodes with no Category, or one Category's id. */
  category: CategoryFilter = "all",
): NodeListRow[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return nodes
    .filter((node) => !node.deleted_at && (!node.floor_id || node.floor_id === floorId))
    .map((node) => ({
      node,
      category: nodeTypes.find((nodeType) => nodeType.id === node.node_type_id) ?? null,
      page: node.page_index + 1,
    }))
    .filter((row) => category === "all" || (row.category?.id ?? null) === category)
    .filter((row) => {
      if (words.length === 0) return true;
      const text = [row.node.title, row.category?.name, row.node.location].filter(Boolean).join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.page - b.page || compareTags(a.node.title, b.node.title));
}

export type CategoryFilter = "all" | string | null;

/**
 * The Categories used on this floor, with how many Nodes each has, in the
 * walkthrough's Category order; Nodes with no Category come last.
 */
export function nodeCategoryCounts(
  nodes: readonly LocalNode[],
  nodeTypes: readonly LocalNodeType[],
  floorId: string | null,
) {
  const counts = new Map<string | null, number>();
  for (const { node } of nodeListRows(nodes, nodeTypes, floorId)) {
    const key = node.node_type_id && nodeTypes.some((t) => t.id === node.node_type_id) ? node.node_type_id : null;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rows: Array<{ id: string | null; name: string; color: string | null; count: number }> = [];
  for (const nodeType of nodeTypes) {
    const count = counts.get(nodeType.id);
    if (count) rows.push({ id: nodeType.id, name: nodeType.name, color: nodeType.color, count });
  }
  const none = counts.get(null);
  if (none) rows.push({ id: null, name: "No category", color: null, count: none });
  return rows;
}

/** The Nodes drawn on one page of the walkthrough's plan (page counted from 0). */
export function nodesOnPage(nodes: readonly LocalNode[], floorId: string | null, pageIndex: number) {
  return nodes.filter(
    (node) => !node.deleted_at && node.page_index === pageIndex && (!node.floor_id || node.floor_id === floorId),
  );
}

/** "Building A · Wing East · Floor 2" from the server's copies, or null when none is set. */
export function nodePlaceLine(node: Pick<LocalNode, "building" | "wing" | "floor_label">) {
  const parts = [
    node.building?.trim() ? `Building ${node.building.trim()}` : null,
    node.wing?.trim() ? `Wing ${node.wing.trim()}` : null,
    node.floor_label?.trim() ? `Floor ${node.floor_label.trim()}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Where a Node sat, as 0..1 fractions of the page, from its stored spot
 * (the phone keeps x and y as percent). Used to undo a move.
 */
export function nodeSpot(node: Pick<LocalNode, "x" | "y">) {
  const clamp = (value: number) => Math.min(1, Math.max(0, value / 100));
  return { xPct: clamp(node.x), yPct: clamp(node.y) };
}
