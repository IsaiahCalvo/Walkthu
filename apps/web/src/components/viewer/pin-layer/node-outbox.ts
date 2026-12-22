import type { CreateNodeInput, CreateNodeResult } from "@/app/actions/node-actions";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
import { dropPendingNodeChange } from "./node-change-outbox";
import { createRowOutbox } from "./row-outbox";
import { createNodeInTurn } from "./send-in-turn";
import {
  clearDraft,
  draftKey,
  readDraft,
  readDraftBaseVersion,
  writeDraft,
  type FieldKey,
} from "./pin-draft-persistence";

/**
 * Nodes placed with no connection (KAL-687).
 *
 * Intended UX: a Node dropped while offline stays on the plan, with what was
 * typed into it, and is saved by itself when the connection comes back, even
 * after a reload. Each one carries its own client id; the server returns the
 * Node an earlier send already made for that id, so a resend never makes two.
 *
 * Kept in localStorage per walkthrough, beside the note and title drafts. A
 * refusal (the plan was deleted, the walkthrough was unshared) drops the Node,
 * as an online refusal does.
 */

export type PendingNode = {
  tempId: string;
  clientId: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  nodeTypeId: string | null;
  title: string;
  placedAt: string;
};

export type ConfirmedNode = Extract<CreateNodeResult, { ok: true }>["node"];

function isPendingNode(value: unknown): value is PendingNode {
  const row = value as Partial<PendingNode> | null;
  return Boolean(
    row &&
      typeof row.tempId === "string" &&
      typeof row.clientId === "string" &&
      typeof row.floorId === "string" &&
      typeof row.pageIndex === "number" &&
      typeof row.xPct === "number" &&
      typeof row.yPct === "number",
  );
}

const outbox = createRowOutbox<PendingNode>({
  prefix: "walkthru:pending-nodes:",
  idOf: (row) => row.tempId,
  isRow: isPendingNode,
});

/** Keeps a Node to send later. Resolves false when this device can't keep it. */
export function keepPendingNode(node: PendingNode): boolean {
  return outbox.put(node.walkthroughId, node);
}

/** Oldest first, the order they were placed in. */
export function listPendingNodes(walkthroughId: string): PendingNode[] {
  return outbox.list(walkthroughId).sort((a, b) => (a.placedAt ?? "").localeCompare(b.placedAt ?? ""));
}

/** The Node another tab just sent or deleted, from its storage event. */
export function pendingNodeGoneInOtherTab(walkthroughId: string, event: StorageEvent): string | null {
  return event.newValue === null ? outbox.idFromKey(walkthroughId, event.key) : null;
}

export function removePendingNodeRecord(walkthroughId: string, tempId: string) {
  outbox.remove(walkthroughId, tempId);
}

export function dropPendingNode(walkthroughId: string, tempId: string) {
  dropPendingNodeChange(walkthroughId, tempId);
  removePendingNodeRecord(walkthroughId, tempId);
}

export function getPendingNode(walkthroughId: string, tempId: string): PendingNode | undefined {
  return outbox.get(walkthroughId, tempId);
}

export function isPendingNodeId(walkthroughId: string, nodeId: string) {
  return outbox.get(walkthroughId, nodeId) !== undefined;
}

/** Moves what was typed into a pending Node over to its saved id. */
export function moveNodeDrafts(walkthroughId: string, fromId: string, toId: string) {
  for (const field of ["title", "notes"] as FieldKey[]) {
    const from = draftKey.node(walkthroughId, fromId, field);
    const value = readDraft(from);
    if (value === null) continue;
    const baseVersion = readDraftBaseVersion(from);
    const to = draftKey.node(walkthroughId, toId, field);
    if (readDraft(to) === null) {
      writeDraft(
        to,
        value,
        baseVersion !== undefined ? { baseVersion } : undefined,
      );
    }
    clearDraft(from);
  }
}

export function createInputFor(node: PendingNode): CreateNodeInput {
  return {
    walkthroughId: node.walkthroughId,
    floorId: node.floorId,
    pageIndex: node.pageIndex,
    xPct: node.xPct,
    yPct: node.yPct,
    nodeTypeId: node.nodeTypeId,
    clientId: node.clientId,
  };
}

export type FlushNodesEnv = {
  create: (input: CreateNodeInput) => Promise<CreateNodeResult>;
  onConfirmed: (pending: PendingNode, node: ConfirmedNode) => void;
  onRefused: (pending: PendingNode, reason: string) => void;
};

const running = new Map<string, Promise<number>>();

/** Sends every pending Node of a walkthrough, oldest first. Resolves with how many landed. */
export function flushPendingNodes(walkthroughId: string, env: FlushNodesEnv): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) return current;
  const run = flushOnce(walkthroughId, env).finally(() => running.delete(walkthroughId));
  running.set(walkthroughId, run);
  return run;
}

async function flushOnce(walkthroughId: string, env: FlushNodesEnv): Promise<number> {
  let sent = 0;
  for (const pending of listPendingNodes(walkthroughId)) {
    const result = await orUnreachable(
      createNodeInTurn(walkthroughId, async () => {
        // Deleted on this device since the run started, or saved by the send
        // that was ahead of this one.
        if (!isPendingNodeId(walkthroughId, pending.tempId)) return null;
        return env.create(createInputFor(pending));
      }),
    );
    if (result === null) continue;
    if (isUnreachable(result)) break;
    // Deleted while the send was in flight: the caller's created-event
    // handler deletes the saved copy.
    if (result.ok) {
      removePendingNodeRecord(walkthroughId, pending.tempId);
      moveNodeDrafts(walkthroughId, pending.tempId, result.node.id);
      env.onConfirmed(pending, result.node);
      sent += 1;
    } else {
      dropPendingNode(walkthroughId, pending.tempId);
      env.onRefused(pending, result.reason);
    }
  }
  return sent;
}
