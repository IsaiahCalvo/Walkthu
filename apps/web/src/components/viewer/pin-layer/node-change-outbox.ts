import {
  deleteNodeAction,
  restoreNodeAction,
  updateNodeAction,
  type DeleteNodeResult,
  type RestoreNodeResult,
  type UpdateNodeInput,
  type UpdateNodeResult,
} from "@/app/actions/node-actions";
import type { NodePlace } from "@/lib/node-change-conflict";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { isUnreachable, orUnreachable, type Unreachable } from "@/lib/server-reach";
import { announceNodeChangeRefused } from "./node-change-refusals";
import { isUnsavedNodeId } from "./smart-delete-behavior";

/**
 * Node changes made with no connection (KAL-688).
 *
 * Intended UX: moving a Node, changing its Category or Location, or deleting
 * it while offline sticks, on screen and after a reload, and is sent by
 * itself when the connection comes back. Changes to one Node merge into one
 * save, so only its last position or Category goes up. A Node placed offline
 * (node-outbox.ts) keeps its changes under its stand-in id until it is saved.
 *
 * While a Node has a change waiting, newer changes join it instead of going
 * straight to the server, so an older queued value never lands last.
 *
 * Typed titles ride on the title drafts (draft-resend.ts); a title here only
 * comes from Undo or Redo.
 *
 * A move or delete made offline is checked against newer work from another
 * device when it goes up (#610): a move carries where the Node was, a delete
 * how long ago it was made. When the Node changed meanwhile, the server keeps
 * the newer work and the user is told, with a way to apply theirs anyway.
 * Undo of a delete already on its way asks for the Node back (#612).
 */

export type NodeChangeFields = Omit<UpdateNodeInput, "nodeId" | "expected">;

export type PendingNodeChange = {
  nodeId: string;
  fields: NodeChangeFields;
  deleted?: boolean;
  /** Where the Node was when this device first moved it offline. */
  base?: NodePlace;
  /** When the delete was made, by this device's clock. */
  deletedAt?: number;
  /** Undo came after the delete had gone up: ask for the Node back. */
  restore?: boolean;
};

/** Why a change was refused, when the server says more than a reason. */
export type NodeChangeRefusal = {
  movedTo?: Required<NodePlace>;
  changedSince?: true;
  restore?: true;
};

const POSITION_FIELDS = ["pageIndex", "xPct", "yPct", "floorId"] as const;

const KEY_PREFIX = "walkthru:pending-node-changes:";

function storageKey(walkthroughId: string) {
  return `${KEY_PREFIX}${walkthroughId}`;
}

function readAll(walkthroughId: string): PendingNodeChange[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(walkthroughId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return (parsed as PendingNodeChange[]).filter(
      (row) => row && typeof row.nodeId === "string" && row.fields && typeof row.fields === "object",
    );
  } catch {
    return [];
  }
}

function writeAll(walkthroughId: string, rows: PendingNodeChange[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (rows.length === 0) window.localStorage.removeItem(storageKey(walkthroughId));
    else window.localStorage.setItem(storageKey(walkthroughId), JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

/** What waits to go up, as the screen shows it. */
export function listPendingNodeChanges(walkthroughId: string): PendingNodeChange[] {
  return readAll(walkthroughId).map((row) => ({
    nodeId: row.nodeId,
    fields: row.fields,
    ...(row.deleted ? { deleted: true } : {}),
  }));
}

export function hasPendingNodeChange(walkthroughId: string, nodeId: string) {
  return readAll(walkthroughId).some((row) => row.nodeId === nodeId);
}

/** Adds a change to the Node's waiting save. False when this device can't keep it. */
export function queueNodeChange(
  walkthroughId: string,
  nodeId: string,
  change: { fields?: NodeChangeFields; deleted?: boolean; base?: NodePlace },
): boolean {
  const rows = readAll(walkthroughId);
  const index = rows.findIndex((row) => row.nodeId === nodeId);
  const previous: PendingNodeChange = index >= 0 ? rows[index]! : { nodeId, fields: {} };
  if (change.deleted && previous.restore) {
    // The delete is on the server and its Undo hasn't gone up yet: deleting
    // again leaves nothing to send.
    return writeAll(walkthroughId, rows.filter((row) => row.nodeId !== nodeId));
  }
  // The first spot seen is the one the server had; later moves start from
  // this device's own queued spot.
  const base = previous.base ?? (isUnsavedNodeId(nodeId) ? undefined : change.base);
  const deleted = previous.deleted || change.deleted;
  const deletedAt = previous.deletedAt ?? (change.deleted ? Date.now() : undefined);
  const next: PendingNodeChange = {
    nodeId,
    fields: { ...previous.fields, ...(change.fields ?? {}) },
    ...(deleted ? { deleted: true } : {}),
    ...(base ? { base } : {}),
    ...(deleted && deletedAt !== undefined ? { deletedAt } : {}),
    ...(previous.restore ? { restore: true } : {}),
  };
  if (index >= 0) rows[index] = next;
  else rows.push(next);
  return writeAll(walkthroughId, rows);
}

// Deletes on their way to the server, by `walkthroughId:nodeId`.
const sendingDeletes = new Set<string>();

/**
 * Undo of a queued delete. Before it is sent, the delete is just forgotten.
 * While it is on its way, the Node is asked back once it lands (#612).
 */
export function cancelQueuedDelete(walkthroughId: string, nodeId: string): boolean {
  const rows = readAll(walkthroughId);
  const row = rows.find((entry) => entry.nodeId === nodeId);
  if (!row?.deleted) return false;
  delete row.deleted;
  delete row.deletedAt;
  if (sendingDeletes.has(`${walkthroughId}:${nodeId}`)) row.restore = true;
  return writeAll(walkthroughId, rows);
}

export function dropPendingNodeChange(walkthroughId: string, nodeId: string) {
  const rows = readAll(walkthroughId);
  const next = rows.filter((row) => row.nodeId !== nodeId);
  if (next.length !== rows.length) writeAll(walkthroughId, next);
}

/** A Node placed offline got its saved id: its waiting changes follow it. */
export function renamePendingNodeChange(walkthroughId: string, fromId: string, toId: string) {
  const rows = readAll(walkthroughId);
  const from = rows.find((row) => row.nodeId === fromId);
  if (!from) return;
  const rest = rows.filter((row) => row.nodeId !== fromId && row.nodeId !== toId);
  const into = rows.find((row) => row.nodeId === toId);
  const deletedAt = into?.deletedAt ?? from.deletedAt;
  rest.push({
    nodeId: toId,
    fields: { ...(into?.fields ?? {}), ...from.fields },
    ...(into?.deleted || from.deleted ? { deleted: true } : {}),
    ...(deletedAt !== undefined ? { deletedAt } : {}),
  });
  writeAll(walkthroughId, rest);
}

type QueuedResult = { ok: true; updatedAt: string; queued: true };

function keepsOffline(walkthroughId: string | null | undefined): walkthroughId is string {
  return Boolean(walkthroughId) && !isDeviceWalkthrough(walkthroughId);
}

/**
 * Saves a Node change, or keeps it on this device when the server can't be
 * reached (and while the Node itself is still waiting to be saved).
 */
export async function saveNodeChange(
  walkthroughId: string | null | undefined,
  nodeId: string,
  fields: NodeChangeFields,
  /** Where the Node was before this change, for a move (#610). */
  base?: NodePlace,
): Promise<UpdateNodeResult | QueuedResult | { ok: false; reason: string }> {
  const queued = (): QueuedResult => ({ ok: true, updatedAt: new Date().toISOString(), queued: true });
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (
    keepsOffline(walkthroughId) &&
    (offline || isUnsavedNodeId(nodeId) || hasPendingNodeChange(walkthroughId, nodeId))
  ) {
    if (queueNodeChange(walkthroughId, nodeId, { fields, base })) {
      if (!offline && !isUnsavedNodeId(nodeId)) void flushPendingNodeChanges(walkthroughId);
      return queued();
    }
  }
  const result = await orUnreachable(updateNodeAction({ nodeId, ...fields }));
  if (isUnreachable(result) && keepsOffline(walkthroughId) && queueNodeChange(walkthroughId, nodeId, { fields, base })) {
    return queued();
  }
  return result;
}

/** Deletes a Node, or keeps the delete on this device until the server can be reached. */
export async function deleteNodeKeepingOffline(
  walkthroughId: string | null | undefined,
  nodeId: string,
): Promise<DeleteNodeResult | QueuedResult> {
  const queued = (): QueuedResult => ({ ok: true, updatedAt: new Date().toISOString(), queued: true });
  if (keepsOffline(walkthroughId) && hasPendingNodeChange(walkthroughId, nodeId)) {
    if (queueNodeChange(walkthroughId, nodeId, { deleted: true })) {
      void flushPendingNodeChanges(walkthroughId);
      return queued();
    }
  }
  const result = await orUnreachable(deleteNodeAction({ nodeId }));
  if (isUnreachable(result) && keepsOffline(walkthroughId) && queueNodeChange(walkthroughId, nodeId, { deleted: true })) {
    return queued();
  }
  return result;
}

export type FlushNodeChangesEnv = {
  update: typeof updateNodeAction;
  remove: typeof deleteNodeAction;
  restore?: (input: { nodeId: string }) => Promise<RestoreNodeResult>;
  onRefused?: (change: PendingNodeChange, reason: string, refusal?: NodeChangeRefusal) => void;
};

const DEFAULT_ENV: FlushNodeChangesEnv = { update: updateNodeAction, remove: deleteNodeAction };

const running = new Map<string, Promise<number>>();

/** Sends every waiting Node change of a walkthrough. Resolves with how many landed. */
export function flushPendingNodeChanges(
  walkthroughId: string,
  env: FlushNodeChangesEnv = DEFAULT_ENV,
): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) return current;
  const run = flushOnce(walkthroughId, env).finally(() => running.delete(walkthroughId));
  running.set(walkthroughId, run);
  return run;
}

async function flushOnce(walkthroughId: string, env: FlushNodeChangesEnv): Promise<number> {
  let sent = 0;
  const refuse = (change: PendingNodeChange, reason: string, refusal?: NodeChangeRefusal) => {
    announceNodeChangeRefused({ walkthroughId, change, reason, ...(refusal ? { refusal } : {}) });
    if (refusal) env.onRefused?.(change, reason, refusal);
    else env.onRefused?.(change, reason);
  };
  // Re-read each time: a change may join or a Node may be renamed meanwhile.
  for (;;) {
    const change = readAll(walkthroughId).find((row) => !isUnsavedNodeId(row.nodeId));
    if (!change) break;

    if (change.restore) {
      const restore = env.restore ?? ((input: { nodeId: string }) => restoreNodeAction(input));
      const restored = await orUnreachable(restore({ nodeId: change.nodeId }));
      if (isUnreachable(restored)) break;
      const rows = readAll(walkthroughId);
      const row = rows.find((entry) => entry.nodeId === change.nodeId);
      if (!restored.ok) {
        writeAll(walkthroughId, rows.filter((entry) => entry !== row));
        refuse(change, restored.reason, { restore: true });
        continue;
      }
      sent += 1;
      if (row) {
        delete row.restore;
        const left = row.deleted || Object.keys(row.fields).length > 0;
        writeAll(walkthroughId, left ? rows : rows.filter((entry) => entry !== row));
      }
      continue;
    }

    const key = `${walkthroughId}:${change.nodeId}`;
    let result: UpdateNodeResult | DeleteNodeResult | { ok: true } | Unreachable;
    if (change.deleted) {
      sendingDeletes.add(key);
      try {
        result = await orUnreachable(
          env.remove({
            nodeId: change.nodeId,
            ...(change.deletedAt !== undefined ? { queuedAgeMs: Math.max(0, Date.now() - change.deletedAt) } : {}),
          }),
        );
      } finally {
        sendingDeletes.delete(key);
      }
    } else if (Object.keys(change.fields).length === 0) {
      result = { ok: true };
    } else {
      result = await orUnreachable(
        env.update({ nodeId: change.nodeId, ...change.fields, ...(change.base ? { expected: change.base } : {}) }),
      );
    }
    if (isUnreachable(result)) break;
    const now = readAll(walkthroughId).find((row) => row.nodeId === change.nodeId);
    // Something joined while this one was on its way: send again with it.
    if (now && JSON.stringify(now) !== JSON.stringify(change)) continue;
    dropPendingNodeChange(walkthroughId, change.nodeId);
    if (result.ok) {
      sent += 1;
      continue;
    }
    if ("movedTo" in result && result.movedTo) {
      // The move gives way to the newer spot; the rest of the change still
      // goes up.
      const rest: NodeChangeFields = { ...change.fields };
      for (const field of POSITION_FIELDS) delete rest[field];
      if (Object.keys(rest).length > 0) queueNodeChange(walkthroughId, change.nodeId, { fields: rest });
      refuse(change, result.reason, { movedTo: result.movedTo });
      continue;
    }
    if ("changedSince" in result && result.changedSince) {
      refuse(change, result.reason, { changedSince: true });
      continue;
    }
    refuse(change, result.reason);
  }
  return sent;
}
