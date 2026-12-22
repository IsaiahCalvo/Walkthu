import {
  deleteNodeKeepingOffline,
  dropPendingNodeChange,
  getPendingNodeChange,
  queueNodeChange,
  type PendingNodeChange,
} from "./node-change-outbox";
import { getPendingNode, keepPendingNode, removePendingNodeRecord, type PendingNode } from "./node-outbox";
import { isUnsavedNodeId } from "./smart-delete-behavior";

/**
 * A Node has a stand-in id until the server has saved it, which offline can
 * take hours. Undo steps made meanwhile name the stand-in, so they need its
 * saved id later, and a stand-in that was deleted has to be able to come back.
 */
const savedIds = new Map<string, string>();
const setAside = new Map<string, { node?: PendingNode; change?: PendingNodeChange }>();

export function noteSavedNode(tempId: string, nodeId: string) {
  savedIds.set(tempId, nodeId);
}

/** The id the server knows a Node by, or its stand-in id while it has none. */
export function savedNodeId(nodeId: string): string {
  return savedIds.get(nodeId) ?? nodeId;
}

/** Deletes a Node. One not saved yet is only set aside, never sent. */
export async function deleteNodeOrStandIn(walkthroughId: string, nodeId: string): Promise<boolean> {
  const id = savedNodeId(nodeId);
  if (!isUnsavedNodeId(id)) return (await deleteNodeKeepingOffline(walkthroughId, id)).ok;
  setAside.set(id, { node: getPendingNode(walkthroughId, id), change: getPendingNodeChange(walkthroughId, id) });
  dropPendingNodeChange(walkthroughId, id);
  removePendingNodeRecord(walkthroughId, id);
  return true;
}

/** Undo of that: the stand-in waits to be saved again. False when it isn't set aside. */
export function bringBackStandIn(walkthroughId: string, tempId: string): boolean {
  const kept = setAside.get(tempId);
  if (!kept) return false;
  setAside.delete(tempId);
  if (kept.node) keepPendingNode(kept.node);
  if (kept.change) queueNodeChange(walkthroughId, tempId, { fields: kept.change.fields, base: kept.change.base });
  return true;
}

/** True once for a stand-in deleted while its save was on the way: the saved Node has to go too. */
export function takeSetAside(tempId: string): boolean {
  return setAside.delete(tempId);
}
