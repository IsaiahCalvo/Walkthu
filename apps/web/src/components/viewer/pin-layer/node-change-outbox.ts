import {
  deleteNodeAction,
  updateNodeAction,
  type DeleteNodeResult,
  type UpdateNodeInput,
  type UpdateNodeResult,
} from "@/app/actions/node-actions";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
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
 */

export type NodeChangeFields = Omit<UpdateNodeInput, "nodeId">;

export type PendingNodeChange = {
  nodeId: string;
  fields: NodeChangeFields;
  deleted?: boolean;
};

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

export function listPendingNodeChanges(walkthroughId: string): PendingNodeChange[] {
  return readAll(walkthroughId);
}

export function hasPendingNodeChange(walkthroughId: string, nodeId: string) {
  return readAll(walkthroughId).some((row) => row.nodeId === nodeId);
}

/** Adds a change to the Node's waiting save. False when this device can't keep it. */
export function queueNodeChange(
  walkthroughId: string,
  nodeId: string,
  change: { fields?: NodeChangeFields; deleted?: boolean },
): boolean {
  const rows = readAll(walkthroughId);
  const index = rows.findIndex((row) => row.nodeId === nodeId);
  const previous = index >= 0 ? rows[index]! : { nodeId, fields: {} };
  const next: PendingNodeChange = {
    nodeId,
    fields: { ...previous.fields, ...(change.fields ?? {}) },
    ...(previous.deleted || change.deleted ? { deleted: true } : {}),
  };
  if (index >= 0) rows[index] = next;
  else rows.push(next);
  return writeAll(walkthroughId, rows);
}

/** Undo of a delete that never reached the server: just forget the delete. */
export function cancelQueuedDelete(walkthroughId: string, nodeId: string): boolean {
  const rows = readAll(walkthroughId);
  const row = rows.find((entry) => entry.nodeId === nodeId);
  if (!row?.deleted) return false;
  delete row.deleted;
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
  rest.push({
    nodeId: toId,
    fields: { ...(into?.fields ?? {}), ...from.fields },
    ...(into?.deleted || from.deleted ? { deleted: true } : {}),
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
): Promise<UpdateNodeResult | QueuedResult | { ok: false; reason: string }> {
  const queued = (): QueuedResult => ({ ok: true, updatedAt: new Date().toISOString(), queued: true });
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (
    keepsOffline(walkthroughId) &&
    (offline || isUnsavedNodeId(nodeId) || hasPendingNodeChange(walkthroughId, nodeId))
  ) {
    if (queueNodeChange(walkthroughId, nodeId, { fields })) {
      if (!offline && !isUnsavedNodeId(nodeId)) void flushPendingNodeChanges(walkthroughId);
      return queued();
    }
  }
  const result = await orUnreachable(updateNodeAction({ nodeId, ...fields }));
  if (isUnreachable(result) && keepsOffline(walkthroughId) && queueNodeChange(walkthroughId, nodeId, { fields })) {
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
  onRefused?: (change: PendingNodeChange, reason: string) => void;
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
  // Re-read each time: a change may join or a Node may be renamed meanwhile.
  for (;;) {
    const change = readAll(walkthroughId).find((row) => !isUnsavedNodeId(row.nodeId));
    if (!change) break;
    const result = change.deleted
      ? await orUnreachable(env.remove({ nodeId: change.nodeId }))
      : Object.keys(change.fields).length === 0
        ? ({ ok: true } as const)
        : await orUnreachable(env.update({ nodeId: change.nodeId, ...change.fields }));
    if (isUnreachable(result)) break;
    const now = readAll(walkthroughId).find((row) => row.nodeId === change.nodeId);
    // Something joined while this one was on its way: send again with it.
    if (now && JSON.stringify(now) !== JSON.stringify(change)) continue;
    dropPendingNodeChange(walkthroughId, change.nodeId);
    if (result.ok) sent += 1;
    else env.onRefused?.(change, result.reason);
  }
  return sent;
}
