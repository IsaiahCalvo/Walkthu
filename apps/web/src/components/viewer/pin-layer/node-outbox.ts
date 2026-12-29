import { addCounts, oneRunAtATime } from "@/lib/one-run";
import type { CreateNodeInput, CreateNodeResult } from "@/app/actions/node-actions";
import type { NodeDrop } from "@/lib/node-drop";
import { createLocalRows } from "@/lib/local-rows";
import { asOnlySender } from "@/lib/one-sender";
import { createTabLine } from "@/lib/other-tabs";
import { isUnreachable, mayArrive, orUnreachable } from "@/lib/server-reach";
import { dropPendingNodeChange, queueNodeChange } from "./node-change-outbox";
import { noteSavedNode } from "./saved-node-ids";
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
  /** This device's own recording when it was dropped, and how far into it. */
  recordingId?: string;
  recordingOffsetMs?: number;
  /** A job file made with no connection names it by its client id: that is its shared id from now on. */
  sharedIdIsOut?: true;
  /** A send went out and got no answer: the server may have this Node. */
  maybeSent?: true;
  /** Deleted here after such a send: it is found on the server and deleted there. */
  takenOff?: true;
};

export type ConfirmedNode = Extract<CreateNodeResult, { ok: true }>["node"];

const nodeRows = createLocalRows<PendingNode>({
  prefix: "walkthru:pending-nodes:",
  idOf: (row) => row.tempId,
  isRow: isPendingNode,
});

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

/** Keeps a Node to send later. Resolves false when this device can't keep it. */
export function keepPendingNode(node: PendingNode): boolean {
  return nodeRows.change(node.walkthroughId, (rows) => [
    ...rows.filter((row) => row.tempId !== node.tempId),
    node,
  ]);
}

/** A job file with these Nodes left this device: see `sharedIdIsOut`. */
export function keepSharedIdsOfPendingNodes(walkthroughId: string) {
  nodeRows.change(walkthroughId, (rows) => rows.map((row) => ({ ...row, sharedIdIsOut: true })));
}

/** Oldest first, the order they were placed in. */
export function listPendingNodes(walkthroughId: string): PendingNode[] {
  return nodeRows.list(walkthroughId).filter((row) => !row.takenOff);
}

/** The client ids this device still has to send or take off: a live answer must not show them. */
export function clientIdsNotSettled(walkthroughId: string): Set<string> {
  return new Set(nodeRows.list(walkthroughId).map((row) => row.clientId));
}

/** How many Nodes the server still has to hear about, those taken off too. */
export function countNodesToSend(walkthroughId: string): number {
  return nodeRows.list(walkthroughId).length;
}

/**
 * Deletes a Node that waits here. One whose send may have landed stays as a
 * note to take it off the server too, or it came back on the next open.
 */
export function takeOffPendingNode(walkthroughId: string, tempId: string) {
  nodeRows.change(walkthroughId, (rows) =>
    rows.flatMap((row) => (row.tempId !== tempId ? [row] : row.maybeSent ? [{ ...row, takenOff: true as const }] : [])),
  );
}

/** The Node another tab just sent or deleted, from its storage event. */
export function pendingNodeGoneInOtherTab(walkthroughId: string, event: StorageEvent): string | null {
  return event.newValue === null ? nodeRows.idFromKey(walkthroughId, event.key) : null;
}

export function removePendingNodeRecord(walkthroughId: string, tempId: string) {
  nodeRows.change(walkthroughId, (rows) => rows.filter((row) => row.tempId !== tempId));
}

export function dropPendingNode(walkthroughId: string, tempId: string) {
  dropPendingNodeChange(walkthroughId, tempId);
  removePendingNodeRecord(walkthroughId, tempId);
}

export function getPendingNode(walkthroughId: string, tempId: string): PendingNode | undefined {
  return listPendingNodes(walkthroughId).find((row) => row.tempId === tempId);
}

function nodeRow(walkthroughId: string, tempId: string): PendingNode | undefined {
  return nodeRows.list(walkthroughId).find((row) => row.tempId === tempId);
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

/** When it was dropped, worked out at the moment it is sent (KAL-1005). */
export function nodeDropFields(
  node: Pick<PendingNode, "placedAt" | "recordingId" | "recordingOffsetMs">,
): NodeDrop {
  const age = Date.now() - Date.parse(node.placedAt);
  return {
    ...(Number.isFinite(age) ? { placedAgeMs: Math.max(0, age) } : {}),
    ...(node.recordingId
      ? { recordingId: node.recordingId, recordingOffsetMs: node.recordingOffsetMs }
      : {}),
  };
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
    ...(node.sharedIdIsOut ? { sharedIdIsOut: true } : {}),
    ...nodeDropFields(node),
  };
}

/** What the tab that sent a waiting Node tells the others about the answer. */
type SentNode = { walkthroughId: string; pending: PendingNode } & (
  | { what: "saved" | "taken-off"; node: ConfirmedNode }
  | { what: "refused"; reason: string }
);

const sentNodes = createTabLine<SentNode>("walkthru:nodes-sent");

/** Hears what became of this walk's waiting Nodes when another tab sent them. */
export function hearSentNodes(walkthroughId: string, env: Omit<FlushNodesEnv, "create">): () => void {
  return sentNodes.hear((sent) => {
    if (sent.walkthroughId !== walkthroughId) return;
    if (sent.what === "refused") env.onRefused(sent.pending, sent.reason);
    else if (sent.what === "saved") env.onConfirmed(sent.pending, sent.node);
    else env.onTakenOff?.(sent.pending, sent.node);
  });
}

export type FlushNodesEnv = {
  create: (input: CreateNodeInput) => Promise<CreateNodeResult>;
  onConfirmed: (pending: PendingNode, node: ConfirmedNode) => void;
  onRefused: (pending: PendingNode, reason: string) => void;
  /** Deleted here before its save was answered; its delete goes up next. */
  onTakenOff?: (pending: PendingNode, node: ConfirmedNode) => void;
};

const oneRun = oneRunAtATime(addCounts);

/** Sends every pending Node of a walkthrough, oldest first. Resolves with how many landed. */
export function flushPendingNodes(walkthroughId: string, env: FlushNodesEnv): Promise<number> {
  return oneRun(walkthroughId, () => flushOnce(walkthroughId, env));
}

/**
 * Sends one pending Node, unless it is already on its way: from the click
 * that placed it, or from this walk in another tab (Walkthu #1159).
 */
export function sendPendingNode<T>(clientId: string, send: () => Promise<T>) {
  return asOnlySender(`node:${clientId}`, send);
}

async function flushOnce(walkthroughId: string, env: FlushNodesEnv): Promise<number> {
  let sent = 0;
  for (const pending of nodeRows.list(walkthroughId)) {
    const outcome = await sendPendingNode(pending.clientId, async () => {
      // Deleted on this device, or sent by another tab, since the run started.
      if (!nodeRow(walkthroughId, pending.tempId)) return "gone" as const;
      if (mayArrive()) {
        nodeRows.change(walkthroughId, (rows) =>
          rows.map((row) => (row.tempId === pending.tempId ? { ...row, maybeSent: true as const } : row)),
        );
      }
      const result = await orUnreachable(
        createNodeInTurn(walkthroughId, () => env.create(createInputFor(pending))),
      );
      if (isUnreachable(result)) return "unreachable" as const;
      if (nodeRow(walkthroughId, pending.tempId)?.takenOff) {
        if (result.ok) {
          // Undo finds the saved Node from here on.
          noteSavedNode(pending.tempId, result.node.id);
          env.onTakenOff?.(pending, result.node);
          sentNodes.tell({ walkthroughId, what: "taken-off", pending, node: result.node });
          queueNodeChange(walkthroughId, result.node.id, { deleted: true });
        }
        dropPendingNode(walkthroughId, pending.tempId);
        return "sent" as const;
      }
      // Deleted while the send was in flight: the caller's created-event
      // handler deletes the saved copy.
      if (result.ok) {
        removePendingNodeRecord(walkthroughId, pending.tempId);
        moveNodeDrafts(walkthroughId, pending.tempId, result.node.id);
        env.onConfirmed(pending, result.node);
        sentNodes.tell({ walkthroughId, what: "saved", pending, node: result.node });
        return "sent" as const;
      }
      dropPendingNode(walkthroughId, pending.tempId);
      env.onRefused(pending, result.reason);
      sentNodes.tell({ walkthroughId, what: "refused", pending, reason: result.reason });
      return "refused" as const;
    });
    if (outcome === "unreachable") break;
    if (outcome === "sent") sent += 1;
  }
  return sent;
}
