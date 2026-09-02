import {
  WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT,
  addWalkthroughSignalListener,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import type { NodeTypeRecord } from "@/lib/walkthroughs";

export const DEFAULT_RING = "var(--accent)";
export const DEFAULT_FILL = "#ffffff";
export const DEFAULT_VISIBLE_TILE_LIMIT = 8;
export const LONG_PRESS_MS = 550;
export const EMPTY_ORDER_SNAPSHOT = "[]";

const ORDER_KEY_PREFIX = "walkthrough.nodeDock.order.";

export function getNodeDockOrderKey(templateId: string | null): string {
  return `${ORDER_KEY_PREFIX}${templateId ?? "fallback"}`;
}

export function readOrderSnapshot(orderKey: string): string {
  if (typeof window === "undefined") return EMPTY_ORDER_SNAPSHOT;
  try {
    return window.localStorage.getItem(orderKey) ?? EMPTY_ORDER_SNAPSHOT;
  } catch {
    return EMPTY_ORDER_SNAPSHOT;
  }
}

export function writeOrderSnapshot(orderKey: string, nextIds: string[]): void {
  try {
    window.localStorage.setItem(orderKey, JSON.stringify(nextIds));
    dispatchWalkthroughSignal(WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT);
  } catch {
    // ignore local preference persistence failures
  }
}

export function subscribeToOrderChanges(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  function handleStorage(event: StorageEvent) {
    if (event.key?.startsWith(ORDER_KEY_PREFIX)) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorage);
  const removeOrderChanged = addWalkthroughSignalListener(
    WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT,
    onStoreChange,
  );
  return () => {
    window.removeEventListener("storage", handleStorage);
    removeOrderChanged();
  };
}

export function parseOrderSnapshot(
  snapshot: string,
  activeCategoryIds: string[],
): string[] {
  try {
    const parsed = JSON.parse(snapshot);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string =>
        typeof id === "string" && activeCategoryIds.includes(id),
    );
  } catch {
    return [];
  }
}

export function orderNodeDockCategories(
  nodeTypes: NodeTypeRecord[],
  orderedIds: string[],
): NodeTypeRecord[] {
  const byId = new Map(nodeTypes.map((nodeType) => [nodeType.id, nodeType]));
  const ordered = orderedIds
    .map((id) => byId.get(id))
    .filter((nodeType): nodeType is NodeTypeRecord => Boolean(nodeType));
  const remaining = nodeTypes.filter((nodeType) => !orderedIds.includes(nodeType.id));
  return [...ordered, ...remaining];
}

export function clampNodeDockVisibleLimit(visibleTileLimit: number): number {
  return Math.min(10, Math.max(5, Math.round(visibleTileLimit)));
}

export function splitNodeDockCategories(
  nodeTypes: NodeTypeRecord[],
  visibleTileLimit: number,
) {
  const clampedVisibleLimit = clampNodeDockVisibleLimit(visibleTileLimit);
  const visibleCategories = nodeTypes.slice(0, clampedVisibleLimit);
  const overflowCategories = nodeTypes.slice(clampedVisibleLimit);
  const overflowCount = Math.max(0, nodeTypes.length - visibleCategories.length);
  const overflowColumns = Math.max(1, Math.min(3, overflowCategories.length));
  const overflowWidth = overflowColumns * 76 + 8;

  return {
    visibleCategories,
    overflowCategories,
    overflowCount,
    overflowColumns,
    overflowWidth,
  };
}

export function getNodeDockGlyphText(nodeType: NodeTypeRecord): string {
  return nodeType.glyph?.trim() || firstNodeDockLetter(nodeType.name);
}

function firstNodeDockLetter(name: string | null | undefined): string {
  if (!name) return "";
  // Case-preserving fallback: match whatever the user named the category.
  return name.trim().charAt(0);
}
