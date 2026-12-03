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
