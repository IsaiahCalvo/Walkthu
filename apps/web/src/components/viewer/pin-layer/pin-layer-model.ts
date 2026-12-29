import type { PendingMediaUpload } from "./pin-state";
import type {
  FloorRecord,
  MediaRecord,
  NodeContentAudit,
  NodeRecord,
  NodeTypeRecord,
  NoteRecord,
} from "@/lib/walkthroughs";
import { hasAnyContent, isNotesEmpty } from "./smart-delete-behavior";

export type PinLayerPage = {
  floorId: string;
  pageIndex: number;
};

const EMPTY_PAGE_NODES: readonly NodeRecord[] = Object.freeze([]);

export type NodeContentDetails = {
  hasContent: boolean;
  attachedContent: string[];
};

export function pinLayerPageKey({
  floorId,
  pageIndex,
}: PinLayerPage): string {
  return `${floorId}:${pageIndex}`;
}

export function buildPinLayerPages(
  floors: readonly FloorRecord[],
  pageCount: Record<string, number>,
  addedPages: readonly { floorId: string; pageIndex: number }[] = [],
): PinLayerPage[] {
  const result: PinLayerPage[] = [];
  for (const floor of floors) {
    const count = pageCount[floor.id] ?? 1;
    for (let pageIndex = 0; pageIndex < count; pageIndex++) {
      result.push({ floorId: floor.id, pageIndex });
    }
    // Blank pages host nodes like any page.
    for (const page of addedPages) {
      if (page.floorId === floor.id) result.push({ floorId: floor.id, pageIndex: page.pageIndex });
    }
  }
  return result;
}

export function bucketPinLayerNodesByPage(
  nodes: readonly NodeRecord[],
): ReadonlyMap<string, readonly NodeRecord[]> {
  const buckets = new Map<string, NodeRecord[]>();
  for (const node of nodes) {
    const key = pinLayerPageKey({
      floorId: node.floor_id,
      pageIndex: node.pageIndex,
    });
    const pageNodes = buckets.get(key);
    if (pageNodes) pageNodes.push(node);
    else buckets.set(key, [node]);
  }
  for (const pageNodes of buckets.values()) pageNodes.sort(compareReadingOrder);
  return buckets;
}

// Nodes sit on the page in reading order, top to bottom, then left to right,
// so Tab walks them the way the plan reads and the order stays put when a
// Node is edited (the server list comes newest edit first).
function compareReadingOrder(a: NodeRecord, b: NodeRecord): number {
  return a.yPct - b.yPct || a.xPct - b.xPct || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function getPinLayerPageNodes(
  nodesByPage: ReadonlyMap<string, readonly NodeRecord[]>,
  page: PinLayerPage,
): readonly NodeRecord[] {
  return nodesByPage.get(pinLayerPageKey(page)) ?? EMPTY_PAGE_NODES;
}

export function mergeEffectiveNodes({
  nodes,
  optimisticNodes,
  optimisticTitles,
  optimisticNodeTypeIds = new Map(),
  deletedNodeIds,
}: {
  nodes: readonly NodeRecord[];
  optimisticNodes: ReadonlyMap<string, NodeRecord>;
  optimisticTitles: ReadonlyMap<string, string>;
  optimisticNodeTypeIds?: ReadonlyMap<string, string | null>;
  deletedNodeIds: ReadonlySet<string>;
}): readonly NodeRecord[] {
  const hasTitleOverrides = optimisticTitles.size > 0;
  const hasTypeOverrides = optimisticNodeTypeIds.size > 0;
  const hasOptimisticAdds = optimisticNodes.size > 0;
  const hasTombstones = deletedNodeIds.size > 0;
  if (!hasTitleOverrides && !hasTypeOverrides && !hasOptimisticAdds && !hasTombstones) {
    return nodes;
  }

  const apply = (node: NodeRecord): NodeRecord => {
    let next = node;
    const title = optimisticTitles.get(node.id);
    if (title !== undefined && title !== node.title) next = { ...next, title };
    if (optimisticNodeTypeIds.has(node.id)) {
      const nodeTypeId = optimisticNodeTypeIds.get(node.id) ?? null;
      if (nodeTypeId !== (node.nodeTypeId ?? null)) next = { ...next, nodeTypeId };
    }
    return next;
  };

  const serverIds = new Set(nodes.map((node) => node.id));
  const merged = nodes
    .filter((node) => !deletedNodeIds.has(node.id))
    .map(apply);
  if (hasOptimisticAdds) {
    for (const [id, node] of optimisticNodes) {
      if (!serverIds.has(id) && !deletedNodeIds.has(id)) merged.push(apply(node));
    }
  }
  return merged;
}

export function mapNodesById(nodes: readonly NodeRecord[]): Map<string, NodeRecord> {
  const map = new Map<string, NodeRecord>();
  for (const node of nodes) map.set(node.id, node);
  return map;
}

export function mapNodeTypesById(
  nodeTypes: readonly NodeTypeRecord[],
): Map<string, NodeTypeRecord> {
  const map = new Map<string, NodeTypeRecord>();
  for (const type of nodeTypes) map.set(type.id, type);
  return map;
}

export function mergeEffectiveNodeMedia({
  nodeMedia,
  confirmedMedia,
  deletedMediaIds,
  kind,
}: {
  nodeMedia: Record<string, MediaRecord[]>;
  confirmedMedia: ReadonlyMap<string, readonly MediaRecord[]>;
  deletedMediaIds: ReadonlySet<string>;
  kind: "media" | "audio";
}): Record<string, MediaRecord[]> {
  const noChanges = confirmedMedia.size === 0 && deletedMediaIds.size === 0;
  if (noChanges) return nodeMedia;

  const merged: Record<string, MediaRecord[]> = {};
  for (const [pinId, list] of Object.entries(nodeMedia)) {
    merged[pinId] =
      deletedMediaIds.size > 0
        ? list.filter((media) => !deletedMediaIds.has(media.id))
        : list;
  }

  for (const [pinId, optimistic] of confirmedMedia) {
    const existing = merged[pinId] ?? [];
    const existingIds = new Set(existing.map((media) => media.id));
    const additions = optimistic.filter((media) => {
      const matchesKind = kind === "audio" ? media.kind === "audio" : media.kind !== "audio";
      return matchesKind && !existingIds.has(media.id) && !deletedMediaIds.has(media.id);
    });
    if (additions.length > 0) merged[pinId] = [...existing, ...additions];
  }

  return merged;
}

export function getNodeContentDetails({
  pinId,
  nodeMedia,
  nodeAudio,
  nodeNotes,
  nodeContentAudit,
  nodeContentAuditComplete,
  confirmedMedia,
  deletedMediaIds,
  recentNoteText,
  pendingUploads = [],
}: {
  pinId: string;
  nodeMedia: Record<string, MediaRecord[]>;
  nodeAudio: Record<string, MediaRecord[]>;
  nodeNotes: Record<string, NoteRecord>;
  nodeContentAudit?: Record<string, NodeContentAudit>;
  nodeContentAuditComplete?: boolean;
  confirmedMedia: ReadonlyMap<string, readonly MediaRecord[]>;
  deletedMediaIds: ReadonlySet<string>;
  recentNoteText: ReadonlyMap<string, string>;
  /** The Node's own files that are only on this device so far. */
  pendingUploads?: ReadonlyArray<Pick<PendingMediaUpload, "localId" | "kind" | "status">>;
}): NodeContentDetails {
  const audited = nodeContentAudit?.[pinId];
  const confirmed = confirmedMedia.get(pinId) ?? [];
  const mediaIds = new Set((nodeMedia[pinId] ?? []).map((media) => media.id));
  const audioIds = new Set((nodeAudio[pinId] ?? []).map((media) => media.id));
  for (const item of confirmed) {
    if (item.kind === "audio") audioIds.add(item.id);
    else mediaIds.add(item.id);
  }
  // Counted on top of the server's own count, which can't know of them.
  const waiting = pendingUploads.filter((upload) => upload.status === "waiting");
  const waitingAudio = waiting.filter((upload) => upload.kind === "audio").length;
  const waitingMedia = waiting.length - waitingAudio;

  const mediaCount = Math.max(
    Array.from(mediaIds).filter((id) => !deletedMediaIds.has(id)).length,
    audited?.mediaCount ?? 0,
  ) + waitingMedia;
  const audioCount = Math.max(
    Array.from(audioIds).filter((id) => !deletedMediaIds.has(id)).length,
    audited?.audioCount ?? 0,
  ) + waitingAudio;
  const effectiveNotes = recentNoteText.get(pinId) ?? nodeNotes[pinId]?.text;
  const hasNotes = !isNotesEmpty(effectiveNotes) || Boolean(audited?.hasNotes);
  const attachedContent = [
    hasNotes ? "notes" : null,
    audioCount > 0 ? `${audioCount} audio ${audioCount === 1 ? "file" : "files"}` : null,
    mediaCount > 0 ? `${mediaCount} media ${mediaCount === 1 ? "item" : "items"}` : null,
  ].filter((item): item is string => item !== null);
  if (nodeContentAuditComplete !== true) {
    attachedContent.push("content that hasn’t finished loading");
  }

  return {
    hasContent:
      nodeContentAuditComplete !== true ||
      hasAnyContent({ mediaCount, audioCount, hasNotes }),
    attachedContent,
  };
}
