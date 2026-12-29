import type { NodeBefore } from "@/lib/node-change-conflict";
import {
  deleteNodeKeepingOffline,
  dropPendingNodeChange,
  getPendingNodeChange,
  queueNodeChange,
  type PendingNodeChange,
} from "./node-change-outbox";
import { getPendingNode, keepPendingNode, takeOffPendingNode, type PendingNode } from "./node-outbox";
import { noteSavedNode, savedNodeId } from "./saved-node-ids";
import { isUnsavedNodeId } from "./smart-delete-behavior";

export { noteSavedNode, savedNodeId };

/**
 * A Node has a stand-in id until the server has saved it, which offline can
 * take hours. Undo steps made meanwhile name the stand-in, so they need its
 * saved id later, and a stand-in that was deleted has to be able to come back.
 */
const setAside = new Map<string, { node?: PendingNode; change?: PendingNodeChange }>();

/** Deletes a Node. One not saved yet is only set aside; it goes up only if an earlier send of it may have landed. */
export async function deleteNodeOrStandIn(walkthroughId: string, nodeId: string): Promise<boolean> {
  const id = savedNodeId(nodeId);
  if (!isUnsavedNodeId(id)) return (await deleteNodeKeepingOffline(walkthroughId, id)).ok;
  setAside.set(id, { node: getPendingNode(walkthroughId, id), change: getPendingNodeChange(walkthroughId, id) });
  dropPendingNodeChange(walkthroughId, id);
  takeOffPendingNode(walkthroughId, id);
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

/**
 * True once for a stand-in deleted while its save was on the way: the saved
 * Node has to go too. What was changed on it moves over to the saved Node, so
 * Undo finds it there.
 */
export function takeSetAside(walkthroughId: string, tempId: string, nodeId: string, saved?: NodeBefore): boolean {
  const kept = setAside.get(tempId);
  if (!kept) return false;
  setAside.delete(tempId);
  if (kept.change) queueNodeChange(walkthroughId, nodeId, { fields: kept.change.fields, base: saved });
  return true;
}
