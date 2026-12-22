import type { CreateNodeInput, CreateNodeResult } from "@/app/actions/node-actions";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
import { dropPendingNodeChange } from "./node-change-outbox";
import { createNodeInTurn } from "./node-create-queue";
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

const KEY_PREFIX = "walkthru:pending-nodes:";

function storageKey(walkthroughId: string) {
  return `${KEY_PREFIX}${walkthroughId}`;
}

function readAll(walkthroughId: string): PendingNode[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(walkthroughId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingNode[]).filter(isPendingNode) : [];
  } catch {
    return [];
  }
}

function writeAll(walkthroughId: string, rows: PendingNode[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (rows.length === 0) window.localStorage.removeItem(storageKey(walkthroughId));
    else window.localStorage.setItem(storageKey(walkthroughId), JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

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
  const rows = readAll(node.walkthroughId).filter((row) => row.tempId !== node.tempId);
  return writeAll(node.walkthroughId, [...rows, node]);
}

export function listPendingNodes(walkthroughId: string): PendingNode[] {
  return readAll(walkthroughId);
}

export function removePendingNodeRecord(walkthroughId: string, tempId: string) {
  const rows = readAll(walkthroughId);
  const next = rows.filter((row) => row.tempId !== tempId);
  if (next.length !== rows.length) writeAll(walkthroughId, next);
}

export function dropPendingNode(walkthroughId: string, tempId: string) {
  dropPendingNodeChange(walkthroughId, tempId);
  removePendingNodeRecord(walkthroughId, tempId);
}

export function isPendingNodeId(walkthroughId: string, nodeId: string) {
  return readAll(walkthroughId).some((row) => row.tempId === nodeId);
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
  for (const pending of readAll(walkthroughId)) {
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
      const rows = readAll(walkthroughId).filter((row) => row.tempId !== pending.tempId);
      writeAll(walkthroughId, rows);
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
