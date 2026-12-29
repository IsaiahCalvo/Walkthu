import { NODE_NOT_FOUND_REASON } from "@/lib/node-change-conflict";
import type { NodeChangeRefusal, PendingNodeChange } from "./node-change-outbox";

/**
 * Node changes kept offline that the server refused when they went up (#610).
 * The outbox announces each one here, whoever started the upload, so the
 * screen can put the Node right and say what happened.
 */
export type NodeChangeRefused = {
  walkthroughId: string;
  change: PendingNodeChange;
  reason: string;
  refusal?: NodeChangeRefusal;
};

/**
 * A save made with a connection was refused because someone else deleted the
 * Node or changed its Tag meanwhile (#1026). Other refusals are told where
 * they happen.
 */
export function announceNewerWork(
  walkthroughId: string,
  change: PendingNodeChange,
  result: { ok: boolean; reason?: string; renamedTo?: string },
) {
  if (result.ok || !result.reason) return;
  if (result.renamedTo !== undefined) {
    announceNodeChangeRefused({
      walkthroughId,
      change,
      reason: result.reason,
      refusal: { renamedTo: result.renamedTo },
    });
  } else if (result.reason === NODE_NOT_FOUND_REASON) {
    announceNodeChangeRefused({ walkthroughId, change, reason: result.reason });
  }
}

/** A Node change the server has, with the time of the row that holds it. */
export type NodeChangeSaved = {
  walkthroughId: string;
  nodeId: string;
  fields: PendingNodeChange["fields"];
  updatedAt: string;
};

const savedListeners = new Set<(event: NodeChangeSaved) => void>();

export function announceNodeChangeSaved(event: NodeChangeSaved) {
  for (const listener of [...savedListeners]) listener(event);
}

export function onNodeChangeSaved(listener: (event: NodeChangeSaved) => void): () => void {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

const listeners = new Set<(event: NodeChangeRefused) => void>();

export function announceNodeChangeRefused(event: NodeChangeRefused) {
  for (const listener of [...listeners]) listener(event);
}

export function onNodeChangeRefused(listener: (event: NodeChangeRefused) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
