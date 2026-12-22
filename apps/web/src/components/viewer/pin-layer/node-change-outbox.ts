import {
  deleteNodeAction,
  restoreNodeAction,
  updateNodeAction,
  type DeleteNodeResult,
  type RestoreNodeResult,
  type UpdateNodeInput,
  type UpdateNodeResult,
} from "@/app/actions/node-actions";
import { nodeMovedSince, type NodePlace } from "@/lib/node-change-conflict";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { createLocalRows } from "@/lib/local-rows";
import { isUnreachable, orUnreachable, type Unreachable } from "@/lib/server-reach";
import { announceNodeChangeRefused } from "./node-change-refusals";
import { answerInTime, inLine } from "./send-in-turn";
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
  /**
   * Spots this device sent and got no answer for. Such a move may still have
   * landed, so finding the Node there is this device's own work, not a move
   * made on another one (KAL-977).
   */
  sentTo?: NodePlace[];
};

/** Why a change was refused, when the server says more than a reason. */
export type NodeChangeRefusal = {
  movedTo?: Required<NodePlace>;
  changedSince?: true;
  restore?: true;
};

const POSITION_FIELDS = ["pageIndex", "xPct", "yPct", "floorId"] as const;

/** More unanswered moves than this of one Node is not worth keeping. */
const SENT_TO_LIMIT = 10;

const changeRows = createLocalRows<PendingNodeChange>({
  prefix: "walkthru:pending-node-changes:",
  idOf: (row) => row.nodeId,
  isRow: (value): value is PendingNodeChange => {
    const row = value as Partial<PendingNodeChange> | null;
    return Boolean(row && typeof row.nodeId === "string" && row.fields && typeof row.fields === "object");
  },
});

/** Changes one waiting row, or drops it when `next` gives nothing back. */
function changeRow(
  walkthroughId: string,
  nodeId: string,
  next: (row: PendingNodeChange) => PendingNodeChange | null,
): boolean {
  return changeRows.change(walkthroughId, (rows) =>
    rows.flatMap((row) => {
      if (row.nodeId !== nodeId) return [row];
      const changed = next(row);
      return changed ? [changed] : [];
    }),
  );
}

/** The spot a change moves its Node to, or null when it moves nothing. */
function placeOf(fields: NodeChangeFields): NodePlace | null {
  const { pageIndex, xPct, yPct, floorId } = fields;
  if (xPct === undefined && yPct === undefined && pageIndex === undefined && floorId === undefined) return null;
  return {
    ...(pageIndex !== undefined ? { pageIndex } : {}),
    ...(xPct !== undefined ? { xPct } : {}),
    ...(yPct !== undefined ? { yPct } : {}),
    ...(floorId !== undefined ? { floorId } : {}),
  };
}

function isAt(place: NodePlace, spot: Required<NodePlace>) {
  return !nodeMovedSince(place, {
    page_index: spot.pageIndex,
    x_pct: spot.xPct,
    y_pct: spot.yPct,
    floor_id: spot.floorId,
  });
}

function withSentTo(row: PendingNodeChange, place: NodePlace | null): PendingNodeChange {
  if (!place) return row;
  const known = (row.sentTo ?? []).filter((spot) => JSON.stringify(spot) !== JSON.stringify(place));
  return { ...row, sentTo: [...known, place].slice(-SENT_TO_LIMIT) };
}

/** What waits to go up, as the screen shows it. */
export function listPendingNodeChanges(walkthroughId: string): PendingNodeChange[] {
  return changeRows.list(walkthroughId).map((row) => ({
    nodeId: row.nodeId,
    fields: row.fields,
    ...(row.deleted ? { deleted: true } : {}),
  }));
}

export function getPendingNodeChange(walkthroughId: string, nodeId: string): PendingNodeChange | undefined {
  return changeRows.list(walkthroughId).find((row) => row.nodeId === nodeId);
}

export function hasPendingNodeChange(walkthroughId: string, nodeId: string) {
  return changeRows.list(walkthroughId).some((row) => row.nodeId === nodeId);
}

/** Adds a change to the Node's waiting save. False when this device can't keep it. */
export function queueNodeChange(
  walkthroughId: string,
  nodeId: string,
  change: {
    fields?: NodeChangeFields;
    deleted?: boolean;
    base?: NodePlace;
    /** The spot a send without an answer may have moved the Node to. */
    sentTo?: NodePlace | null;
  },
): boolean {
  const rows = changeRows.list(walkthroughId);
  const waiting = rows.find((row) => row.nodeId === nodeId);
  const previous: PendingNodeChange = waiting ?? { nodeId, fields: {} };
  if (change.deleted && previous.restore) {
    // The delete is on the server and its Undo hasn't gone up yet: deleting
    // again leaves nothing to send.
    return changeRow(walkthroughId, nodeId, () => null);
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
    ...(previous.sentTo ? { sentTo: previous.sentTo } : {}),
  };
  const kept = withSentTo(next, change.sentTo ?? null);
  return changeRows.change(walkthroughId, (all) =>
    all.some((row) => row.nodeId === nodeId)
      ? all.map((row) => (row.nodeId === nodeId ? kept : row))
      : [...all, kept],
  );
}

// Deletes on their way to the server, by `walkthroughId:nodeId`.
const sendingDeletes = new Set<string>();

/**
 * Undo of a queued delete. Before it is sent, the delete is just forgotten.
 * While it is on its way, the Node is asked back once it lands (#612).
 */
export function cancelQueuedDelete(walkthroughId: string, nodeId: string): boolean {
  const waiting = changeRows.list(walkthroughId).find((entry) => entry.nodeId === nodeId);
  if (!waiting?.deleted) return false;
  return changeRow(walkthroughId, nodeId, (row) => {
    const next = { ...row };
    delete next.deleted;
    delete next.deletedAt;
    if (sendingDeletes.has(`${walkthroughId}:${nodeId}`)) next.restore = true;
    return next;
  });
}

export function dropPendingNodeChange(walkthroughId: string, nodeId: string) {
  changeRow(walkthroughId, nodeId, () => null);
}

/** A Node placed offline got its saved id: its waiting changes follow it. */
export function renamePendingNodeChange(walkthroughId: string, fromId: string, toId: string) {
  if (!hasPendingNodeChange(walkthroughId, fromId)) return;
  changeRows.change(walkthroughId, (rows) => {
    const from = rows.find((row) => row.nodeId === fromId);
    if (!from) return rows;
    const into = rows.find((row) => row.nodeId === toId);
    const deletedAt = into?.deletedAt ?? from.deletedAt;
    return [
      ...rows.filter((row) => row.nodeId !== fromId && row.nodeId !== toId),
      {
        nodeId: toId,
        fields: { ...(into?.fields ?? {}), ...from.fields },
        ...(into?.deleted || from.deleted ? { deleted: true } : {}),
        ...(deletedAt !== undefined ? { deletedAt } : {}),
      },
    ];
  });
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
  const result = await orUnreachable(answerInTime(updateNodeAction({ nodeId, ...fields })));
  if (
    isUnreachable(result) &&
    keepsOffline(walkthroughId) &&
    // The save went out, so it may have landed without its answer.
    queueNodeChange(walkthroughId, nodeId, { fields, base, sentTo: offline ? null : placeOf(fields) })
  ) {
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
  const result = await orUnreachable(answerInTime(deleteNodeAction({ nodeId })));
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
  const run = inLine(`walkthru-node-changes:${walkthroughId}`, () => flushOnce(walkthroughId, env)).finally(
    () => running.delete(walkthroughId),
  );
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
    const change = changeRows.list(walkthroughId).find((row) => !isUnsavedNodeId(row.nodeId));
    if (!change) break;

    if (change.restore) {
      const restore = env.restore ?? ((input: { nodeId: string }) => restoreNodeAction(input));
      const restored = await orUnreachable(answerInTime(restore({ nodeId: change.nodeId })));
      if (isUnreachable(restored)) break;
      if (!restored.ok) {
        dropPendingNodeChange(walkthroughId, change.nodeId);
        refuse(change, restored.reason, { restore: true });
        continue;
      }
      sent += 1;
      changeRow(walkthroughId, change.nodeId, (row) => {
        const next = { ...row };
        delete next.restore;
        return next.deleted || Object.keys(next.fields).length > 0 ? next : null;
      });
      continue;
    }

    const key = `${walkthroughId}:${change.nodeId}`;
    let result: UpdateNodeResult | DeleteNodeResult | { ok: true } | Unreachable;
    if (change.deleted) {
      sendingDeletes.add(key);
      try {
        result = await orUnreachable(
          answerInTime(
            env.remove({
              nodeId: change.nodeId,
              ...(change.deletedAt !== undefined ? { queuedAgeMs: Math.max(0, Date.now() - change.deletedAt) } : {}),
            }),
          ),
        );
      } finally {
        sendingDeletes.delete(key);
      }
    } else if (Object.keys(change.fields).length === 0) {
      result = { ok: true };
    } else {
      result = await orUnreachable(
        answerInTime(
          env.update({ nodeId: change.nodeId, ...change.fields, ...(change.base ? { expected: change.base } : {}) }),
        ),
      );
    }
    if (isUnreachable(result)) {
      const place = change.deleted ? null : placeOf(change.fields);
      if (place) changeRow(walkthroughId, change.nodeId, (row) => withSentTo(row, place));
      break;
    }
    if ("movedTo" in result && result.movedTo) {
      // "Moved elsewhere", but to a spot this device sent it to itself: an
      // earlier send landed and only its answer was lost, or the same walk in
      // another tab sent this change first. Go on from there.
      const spot = result.movedTo;
      const target = placeOf(change.fields);
      if ([...(change.sentTo ?? []), ...(target ? [target] : [])].some((place) => isAt(place, spot))) {
        changeRow(walkthroughId, change.nodeId, (row) => {
          const next = { ...row, base: spot };
          delete next.sentTo;
          return next;
        });
        continue;
      }
    }
    const now = changeRows.list(walkthroughId).find((row) => row.nodeId === change.nodeId);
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
