import { addCounts, oneRunAtATime } from "@/lib/one-run";
import {
  deleteNodeAction,
  restoreNodeAction,
  updateNodeAction,
  type DeleteNodeResult,
  type RestoreNodeResult,
  type UpdateNodeInput,
  type UpdateNodeResult,
} from "@/app/actions/node-actions";
import { nodeMovedSince, savedNodeTitle, type NodeBefore, type NodePlace } from "@/lib/node-change-conflict";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { createInFlight, type Settle } from "@/lib/in-flight";
import { createLocalRows } from "@/lib/local-rows";
import { whileSaving } from "@/lib/saves-in-flight";
import { isUnreachable, orUnreachable, type Unreachable } from "@/lib/server-reach";
import { announceNewerWork, announceNodeChangeRefused, announceNodeChangeSaved } from "./node-change-refusals";
import { answerInTime, inLine } from "./send-in-turn";
import { savedNodeId } from "./saved-node-ids";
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
  /** Where the Node was, and its Tag, when this device first changed them offline. */
  base?: NodeBefore;
  /** When the delete was made, by this device's clock. */
  deletedAt?: number;
  /** The delete went out and got no answer, so it may have landed. */
  deleteSent?: boolean;
  /** Undo came after the delete had gone up: ask for the Node back. */
  restore?: boolean;
  /** That ask went out, so it may have landed without its answer. */
  restoreSent?: boolean;
  /**
   * Spots this device sent and got no answer for. Such a move may still have
   * landed, so finding the Node there is this device's own work, not a move
   * made on another one (KAL-977).
   */
  sentTo?: NodePlace[];
  /** Tags sent with no answer, for the same reason. */
  sentTitles?: string[];
};

/** Why a change was refused, when the server says more than a reason. */
export type NodeChangeRefusal = {
  movedTo?: Required<NodePlace>;
  renamedTo?: string;
  changedSince?: true;
  restore?: true;
  /** It was a note, which stays on this device. */
  note?: true;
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

/** Notes on the row what a send without an answer may have changed. */
function withSent(row: PendingNodeChange, fields: NodeChangeFields | undefined): PendingNodeChange {
  if (!fields) return row;
  const next = withSentTo(row, placeOf(fields));
  if (fields.title === undefined) return next;
  const known = (next.sentTitles ?? []).filter((title) => title !== fields.title);
  return { ...next, sentTitles: [...known, fields.title].slice(-SENT_TO_LIMIT) };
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

/** What another tab just did to a Node's waiting change; null for any other storage event. */
export function nodeChangeInOtherTab(walkthroughId: string, event: StorageEvent) {
  return changeRows.fromOtherTab(walkthroughId, event);
}

export function getPendingNodeChange(walkthroughId: string, nodeId: string): PendingNodeChange | undefined {
  return changeRows.list(walkthroughId).find((row) => row.nodeId === nodeId);
}

export function hasPendingNodeChange(walkthroughId: string, nodeId: string) {
  return changeRows.list(walkthroughId).some((row) => row.nodeId === nodeId);
}

type NewNodeChange = {
  fields?: NodeChangeFields;
  deleted?: boolean;
  deleteSent?: boolean;
  base?: NodeBefore;
  /** What a send without an answer may already have saved. */
  sent?: NodeChangeFields;
  sentTitles?: string[];
};

/** Saves with no answer yet, kept here while the page is put away. */
const nodeSavesInFlight = createInFlight<{ walkthroughId: string; nodeId: string; change: NewNodeChange }>({
  keep: (items) => items.forEach(({ walkthroughId, nodeId, change }) => addNodeChange(walkthroughId, nodeId, change)),
  drop: ([first]) => first && dropPendingNodeChange(first.walkthroughId, first.nodeId),
});

/**
 * A change sent straight to the server and not answered yet. On a dead
 * connection that takes half a minute, and a newer change of the same Node may
 * come meanwhile. The older one then joins the waiting row first, under the
 * newer, so its late "no answer" can't put the Node back where it was
 * (KAL-1048), and the row goes up only after it.
 */
type Straight = { change: NewNodeChange; settle: Settle; joined: boolean; answered: Promise<unknown> };
const straight = new Map<string, Straight[]>();

function joinStraight(walkthroughId: string, nodeId: string) {
  const key = `${walkthroughId}:${nodeId}`;
  const standIns = nodeSavesInFlight.standIns(key).map(({ change }) => change);
  for (const sent of straight.get(key) ?? []) {
    if (sent.joined) continue;
    sent.joined = true;
    if (!standIns.includes(sent.change)) addNodeChange(walkthroughId, nodeId, sent.change);
    sent.settle("kept");
  }
}

function trackSave(walkthroughId: string | null | undefined, nodeId: string, change: NewNodeChange) {
  if (!keepsOffline(walkthroughId)) return { joined: () => false, settle: () => {} };
  const key = `${walkthroughId}:${nodeId}`;
  let answer = () => {};
  const sent: Straight = {
    change,
    settle: nodeSavesInFlight.track(key, { walkthroughId, nodeId, change }),
    joined: false,
    answered: new Promise<void>((resolve) => { answer = resolve; }),
  };
  straight.set(key, [...(straight.get(key) ?? []), sent]);
  return {
    joined: () => sent.joined,
    settle: (how: "kept" | "done") => {
      const rest = (straight.get(key) ?? []).filter((other) => other !== sent);
      if (rest.length > 0) straight.set(key, rest);
      else straight.delete(key);
      sent.settle(how);
      answer();
    },
  };
}

function trackDelete(walkthroughId: string | null | undefined, nodeId: string): Settle {
  return keepsOffline(walkthroughId)
    ? nodeSavesInFlight.track(`${walkthroughId}:${nodeId}`, { walkthroughId, nodeId, change: { deleted: true, deleteSent: true } })
    : () => {};
}

/** Adds a change to the Node's waiting save. False when this device can't keep it. */
export function queueNodeChange(walkthroughId: string, nodeId: string, change: NewNodeChange): boolean {
  // This change waits for real, so an answer to an earlier save must not take
  // the row off this device.
  nodeSavesInFlight.ownRow(`${walkthroughId}:${nodeId}`);
  return addNodeChange(walkthroughId, nodeId, change);
}

function addNodeChange(walkthroughId: string, nodeId: string, change: NewNodeChange): boolean {
  const rows = changeRows.list(walkthroughId);
  const waiting = rows.find((row) => row.nodeId === nodeId);
  const previous: PendingNodeChange = waiting ?? { nodeId, fields: {} };
  if (change.deleted && previous.restore && !previous.restoreSent && !previous.deleteSent) {
    // The delete is on the server and its Undo hasn't gone up yet: deleting
    // again leaves nothing to send. A move that waited with it comes back with
    // the next Undo, as it does for a delete that went up.
    if (Object.keys(previous.fields).length > 0) goneWithDelete.set(`${walkthroughId}:${nodeId}`, previous);
    return changeRow(walkthroughId, nodeId, () => null);
  }
  // The first spot and Tag seen are the ones the server had; later changes
  // start from this device's own queued ones.
  const base = isUnsavedNodeId(nodeId)
    ? previous.base
    : previous.base || change.base
      ? { ...change.base, ...previous.base }
      : undefined;
  const deleted = previous.deleted || change.deleted;
  // The ask for the Node back touches its notes and photos too: with no time
  // on this delete, the server doesn't take that for newer work.
  const deletedAt = previous.deletedAt ?? (change.deleted && !previous.restoreSent ? Date.now() : undefined);
  const next: PendingNodeChange = {
    nodeId,
    fields: { ...previous.fields, ...(change.fields ?? {}) },
    ...(deleted ? { deleted: true } : {}),
    ...(base ? { base } : {}),
    ...(deleted && deletedAt !== undefined ? { deletedAt } : {}),
    ...(previous.deleteSent || change.deleteSent ? { deleteSent: true } : {}),
    ...(previous.restore && !deleted ? { restore: true } : {}),
    ...(previous.restoreSent ? { restoreSent: true } : {}),
    ...(previous.sentTo ? { sentTo: previous.sentTo } : {}),
    ...(previous.sentTitles ? { sentTitles: previous.sentTitles } : {}),
  };
  const withTitles = (change.sentTitles ?? []).reduce((row, title) => withSent(row, { title }), next);
  const kept = withSent(withTitles, change.sent);
  return changeRows.change(walkthroughId, (all) =>
    all.some((row) => row.nodeId === nodeId)
      ? all.map((row) => (row.nodeId === nodeId ? kept : row))
      : [...all, kept],
  );
}

// Deletes on their way to the server, by `walkthroughId:nodeId`.
const sendingDeletes = new Set<string>();

/**
 * A move or a Tag that waited when its Node was deleted. The delete goes up
 * alone, so the server never saw them: Undo brings the Node back as it was
 * last seen here, not as the server had it (KAL-1048).
 */
const goneWithDelete = new Map<string, PendingNodeChange>();

/**
 * Undo of a delete the server has. The ask waits on this device until it is
 * answered: with no connection Undo did nothing, and with a lost answer the
 * Node was back on the server and gone on screen (KAL-1048).
 */
export async function restoreNodeKeepingOffline(walkthroughId: string, nodeId: string): Promise<boolean> {
  const key = `${walkthroughId}:${nodeId}`;
  const left = goneWithDelete.get(key);
  goneWithDelete.delete(key);
  const row: PendingNodeChange = { ...left, nodeId, fields: left?.fields ?? {}, restore: true };
  if (
    keepsOffline(walkthroughId) &&
    changeRows.change(walkthroughId, (rows) => [...rows.filter((other) => other.nodeId !== nodeId), row])
  ) {
    if (typeof navigator === "undefined" || navigator.onLine !== false) void flushPendingNodeChanges(walkthroughId);
    return true;
  }
  const result = await counted(walkthroughId, () => restoreNodeAction({ nodeId }));
  return result.ok;
}

/**
 * Undo of a queued delete. Before it is sent, the delete is just forgotten.
 * While it is on its way, the Node is asked back once it lands (#612). So is
 * one that went out and got no answer: it may have landed, and the Node was
 * back on screen and gone when the walk was opened again (KAL-1018).
 */
export function cancelQueuedDelete(walkthroughId: string, nodeId: string): boolean {
  const waiting = changeRows.list(walkthroughId).find((entry) => entry.nodeId === nodeId);
  if (!waiting?.deleted) return false;
  const undone = changeRow(walkthroughId, nodeId, (row) => {
    const next = { ...row };
    delete next.deleted;
    delete next.deletedAt;
    if (row.restoreSent || row.deleteSent || sendingDeletes.has(`${walkthroughId}:${nodeId}`)) next.restore = true;
    return next;
  });
  if (undone && waiting.deleteSent && (typeof navigator === "undefined" || navigator.onLine !== false)) {
    void flushPendingNodeChanges(walkthroughId);
  }
  return undone;
}

export function dropPendingNodeChange(walkthroughId: string, nodeId: string) {
  changeRow(walkthroughId, nodeId, () => null);
}

/**
 * A Node placed offline got its saved id: its waiting changes follow it.
 * `saved` is where the server has it, and its Tag. Without them a later move
 * was checked against the waiting one, which the server had never seen, and
 * was taken for a clash with another device (KAL-1048).
 */
export function renamePendingNodeChange(walkthroughId: string, fromId: string, toId: string, saved?: NodeBefore) {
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
        ...(into?.base || saved ? { base: { ...into?.base, ...saved } } : {}),
        ...(deletedAt !== undefined ? { deletedAt } : {}),
      },
    ];
  });
}

type QueuedResult = { ok: true; updatedAt: string; queued: true };

function keepsOffline(walkthroughId: string | null | undefined): walkthroughId is string {
  return Boolean(walkthroughId) && !isDeviceWalkthrough(walkthroughId);
}

/** Sends one save. The save status counts it, and a send to Plot waits for it. */
function counted<T>(walkthroughId: string | null | undefined, save: () => Promise<T>): Promise<T | Unreachable> {
  const send = () => orUnreachable(answerInTime(save()));
  return walkthroughId ? whileSaving(walkthroughId, send) : send();
}

/**
 * Saves a Node change, or keeps it on this device when the server can't be
 * reached (and while the Node itself is still waiting to be saved).
 */
export async function saveNodeChange(
  walkthroughId: string | null | undefined,
  /** Its stand-in id works too, also once the Node is saved. */
  changedNodeId: string,
  fields: NodeChangeFields,
  /** The Node's spot or Tag before this change (#610, #1026). */
  base?: NodeBefore,
  /** Tags sent earlier with no answer: finding one there is our own work. */
  sentTitles: string[] = [],
): Promise<UpdateNodeResult | QueuedResult | Unreachable> {
  const nodeId = savedNodeId(changedNodeId);
  const queued = (): QueuedResult => ({ ok: true, updatedAt: new Date().toISOString(), queued: true });
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (
    keepsOffline(walkthroughId) &&
    (offline || isUnsavedNodeId(nodeId) || hasPendingNodeChange(walkthroughId, nodeId) || straight.has(`${walkthroughId}:${nodeId}`))
  ) {
    joinStraight(walkthroughId, nodeId);
    if (queueNodeChange(walkthroughId, nodeId, { fields, base, sentTitles })) {
      if (!offline && !isUnsavedNodeId(nodeId)) void flushPendingNodeChanges(walkthroughId);
      return queued();
    }
  }
  const expected = base?.title === undefined ? {} : { expected: { title: base.title } };
  const sent = trackSave(walkthroughId, nodeId, { fields, base, sentTitles, sent: fields });
  const result = await counted(walkthroughId, () => updateNodeAction({ nodeId, ...fields, ...expected }));
  if (sent.joined() && keepsOffline(walkthroughId)) {
    // A newer change took this one along: say what the server has of it now.
    if (!isUnreachable(result)) {
      changeRow(walkthroughId, nodeId, (row) => afterAnswer(row, fields, result.ok));
    }
    sent.settle("kept");
    if (isUnreachable(result)) return queued();
  }
  if (
    isUnreachable(result) &&
    keepsOffline(walkthroughId) &&
    // The save went out, so it may have landed without its answer.
    queueNodeChange(walkthroughId, nodeId, { fields, base, sentTitles, ...(offline ? {} : { sent: fields }) })
  ) {
    sent.settle("kept");
    return queued();
  }
  sent.settle("done");
  const renamedTo = "renamedTo" in result ? result.renamedTo : undefined;
  if (renamedTo !== undefined && sentTitles.some((title) => savedNodeTitle(title) === renamedTo)) {
    return saveNodeChange(walkthroughId, nodeId, fields, { ...base, title: renamedTo });
  }
  if (walkthroughId && !isUnreachable(result)) {
    announceNewerWork(walkthroughId, { nodeId, fields }, result);
    if (result.ok) announceNodeChangeSaved({ walkthroughId, nodeId, fields, updatedAt: result.updatedAt });
  }
  return result;
}

/** A waiting change once the older one it took along got its answer. */
function afterAnswer(row: PendingNodeChange, fields: NodeChangeFields, saved: boolean): PendingNodeChange {
  const { title } = fields;
  if (saved) {
    return { ...row, base: { ...row.base, ...placeOf(fields), ...(title !== undefined ? { title } : {}) } };
  }
  // A refused Tag is told by whoever sent it, once.
  if (title === undefined || row.fields.title !== title) return row;
  const rest = { ...row.fields };
  delete rest.title;
  return { ...row, fields: rest };
}

/** Deletes a Node, or keeps the delete on this device until the server can be reached. */
export async function deleteNodeKeepingOffline(
  walkthroughId: string | null | undefined,
  nodeId: string,
): Promise<DeleteNodeResult | QueuedResult> {
  const queued = (): QueuedResult => ({ ok: true, updatedAt: new Date().toISOString(), queued: true });
  if (keepsOffline(walkthroughId) && (hasPendingNodeChange(walkthroughId, nodeId) || straight.has(`${walkthroughId}:${nodeId}`))) {
    joinStraight(walkthroughId, nodeId);
    if (queueNodeChange(walkthroughId, nodeId, { deleted: true })) {
      void flushPendingNodeChanges(walkthroughId);
      return queued();
    }
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const settle = trackDelete(walkthroughId, nodeId);
  const result = await counted(walkthroughId, () => deleteNodeAction({ nodeId }));
  if (
    isUnreachable(result) &&
    keepsOffline(walkthroughId) &&
    queueNodeChange(walkthroughId, nodeId, { deleted: true, ...(offline ? {} : { deleteSent: true }) })
  ) {
    settle("kept");
    return queued();
  }
  settle("done");
  return result;
}

export type FlushNodeChangesEnv = {
  update: typeof updateNodeAction;
  remove: typeof deleteNodeAction;
  restore?: (input: { nodeId: string }) => Promise<RestoreNodeResult>;
  onRefused?: (change: PendingNodeChange, reason: string, refusal?: NodeChangeRefusal) => void;
};

const DEFAULT_ENV: FlushNodeChangesEnv = { update: updateNodeAction, remove: deleteNodeAction };

const oneRun = oneRunAtATime(addCounts);

/** Sends every waiting Node change of a walkthrough. Resolves with how many landed. */
export function flushPendingNodeChanges(
  walkthroughId: string,
  env: FlushNodeChangesEnv = DEFAULT_ENV,
): Promise<number> {
  return oneRun(walkthroughId, () =>
    inLine(`walkthru-node-changes:${walkthroughId}`, () => flushOnce(walkthroughId, env)),
  );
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
    const before = straight.get(`${walkthroughId}:${change.nodeId}`);
    if (before) {
      await Promise.all(before.map(({ answered }) => answered));
      continue;
    }

    if (change.restore) {
      changeRow(walkthroughId, change.nodeId, (row) => ({ ...row, restoreSent: true }));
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
        delete next.restoreSent;
        delete next.deleteSent;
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
      changeRow(walkthroughId, change.nodeId, (row) =>
        change.deleted ? { ...row, deleteSent: true } : withSent(row, change.fields),
      );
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
          const next = { ...row, base: { ...row.base, ...spot } };
          delete next.sentTo;
          return next;
        });
        continue;
      }
    }
    const renamedTo = "renamedTo" in result ? result.renamedTo : undefined;
    if (renamedTo !== undefined && change.sentTitles?.some((title) => savedNodeTitle(title) === renamedTo)) {
      // This device's own Tag, from a send whose answer was lost.
      changeRow(walkthroughId, change.nodeId, (row) => {
        const next = { ...row, base: { ...row.base, title: renamedTo } };
        delete next.sentTitles;
        return next;
      });
      continue;
    }
    const now = changeRows.list(walkthroughId).find((row) => row.nodeId === change.nodeId);
    // Undone and deleted again while the first delete was on its way: that one
    // landed, so there is nothing more to send, whatever the time on the row.
    const stillDeleted = result.ok && change.deleted && now?.deleted;
    // Something joined while this one was on its way: send again with it.
    if (now && !stillDeleted && JSON.stringify(now) !== JSON.stringify(change)) {
      // What just landed is what the next send starts from.
      if (result.ok && !change.deleted && change.base) {
        const { title } = change.fields;
        changeRow(walkthroughId, change.nodeId, (row) => ({
          ...row,
          base: { ...row.base, ...placeOf(change.fields), ...(title !== undefined ? { title } : {}) },
        }));
      }
      continue;
    }
    dropPendingNodeChange(walkthroughId, change.nodeId);
    if (result.ok) {
      sent += 1;
      if (!change.deleted && "updatedAt" in result) {
        announceNodeChangeSaved({
          walkthroughId, nodeId: change.nodeId, fields: change.fields, updatedAt: result.updatedAt,
        });
      }
      const gone = now ?? change;
      if (change.deleted && Object.keys(gone.fields).length > 0) {
        const left = { ...gone };
        delete left.deleted;
        delete left.deletedAt;
        delete left.deleteSent;
        delete left.restoreSent;
        goneWithDelete.set(key, left);
      }
      continue;
    }
    if ("movedTo" in result && result.movedTo) {
      // The move gives way to the newer spot; the rest of the change still
      // goes up.
      const rest: NodeChangeFields = { ...change.fields };
      for (const field of POSITION_FIELDS) delete rest[field];
      const title = change.base?.title;
      if (Object.keys(rest).length > 0) {
        queueNodeChange(walkthroughId, change.nodeId, { fields: rest, ...(title !== undefined ? { base: { title } } : {}) });
      }
      refuse(change, result.reason, { movedTo: result.movedTo });
      continue;
    }
    if (renamedTo !== undefined && !result.ok) {
      // The same for a Tag: the newer one stays, the rest still goes up.
      const rest: NodeChangeFields = { ...change.fields };
      delete rest.title;
      if (Object.keys(rest).length > 0) {
        queueNodeChange(walkthroughId, change.nodeId, { fields: rest, ...(change.base ? { base: change.base } : {}) });
      }
      refuse(change, result.reason, { renamedTo });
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
