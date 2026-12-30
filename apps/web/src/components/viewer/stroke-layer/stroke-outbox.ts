import type { CreateAnnotationInput, CreateAnnotationResult } from "@/app/actions/annotation-actions";
import { createInFlight } from "@/lib/in-flight";
import { createLocalRows } from "@/lib/local-rows";
import { createTabLine } from "@/lib/other-tabs";
import { isUnreachable, mayArrive, orUnreachable } from "@/lib/server-reach";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { inLine } from "../pin-layer/send-in-turn";

/**
 * Marks drawn with no connection (KAL-687).
 *
 * Intended UX: a pen or highlighter mark drawn offline stays on the page and
 * is saved by itself when the connection comes back, even after a reload.
 * Each one is sent with its own annotation id and mutation id, which the
 * server treats as one change however often it arrives, so a resend never
 * doubles a mark. Until it is saved it can be deleted but not edited.
 *
 * Kept in localStorage per walkthrough. A refusal drops the mark, as an
 * online refusal does.
 */

export type PendingMark = {
  tempId: string;
  input: CreateAnnotationInput & { annotationId: string; mutationId: string };
  record: AnnotationRecord;
  editedStroke?: AnnotationRecord["stroke"];
  /** A send went out and got no answer: the server may have this mark. */
  maybeSent?: true;
  /** Deleted here after such a send: it is found on the server and deleted there. */
  takenOff?: true;
};

const markRows = createLocalRows<PendingMark>({
  prefix: "walkthru:pending-marks:",
  idOf: (row) => row.tempId,
  isRow: isPendingMark,
});

function isPendingMark(value: unknown): value is PendingMark {
  const row = value as Partial<PendingMark> | null;
  return Boolean(
    row &&
      typeof row.tempId === "string" &&
      row.input &&
      typeof row.input.annotationId === "string" &&
      typeof row.input.mutationId === "string" &&
      row.record &&
      row.record.id === row.tempId,
  );
}

// What this page put in line, by stand-in or mutation id. The rest was left by
// an earlier page or waits in another tab.
const madeHere = new Set<string>();

export function noteMadeHere(id: string) {
  madeHere.add(id);
}

export function isMadeHere(id: string): boolean {
  return madeHere.has(id);
}

// Stand-in ids of the marks known to wait here, so asking about one on every
// draw of the page does not read them all from the device.
const waitingHere = new Set<string>();

/**
 * True for a mark whose first save has no answer yet, which can't take a
 * change of its own. One that waits on this device for a connection can.
 */
export function isMarkOnItsWay(annotationId: string): boolean {
  return annotationId.startsWith("optimistic-") && !waitingHere.has(annotationId);
}

/** Keeps a mark to send later. False when this device can't keep it. */
export function keepPendingMark(walkthroughId: string, mark: PendingMark): boolean {
  noteMadeHere(mark.tempId);
  const kept = markRows.change(walkthroughId, (rows) => [...rows.filter((row) => row.tempId !== mark.tempId), mark]);
  if (kept) waitingHere.add(mark.tempId);
  return kept;
}

export function listPendingMarks(walkthroughId: string): PendingMark[] {
  const waiting = markRows.list(walkthroughId).filter((row) => !row.takenOff);
  for (const { tempId } of waiting) waitingHere.add(tempId);
  return waiting;
}

/** How many new marks the server still has to hear about, those taken off too. */
export function countMarksToSend(walkthroughId: string): number {
  return markRows.list(walkthroughId).length;
}

/** Marks deleted here that the server may still have. */
export function listTakenOffMarks(walkthroughId: string): PendingMark[] {
  return markRows.list(walkthroughId).filter((row) => row.takenOff);
}

/**
 * Deletes a mark that waits here. One whose send may have landed stays as a
 * note to take it off the server too, or it came back on the next open.
 */
export function takeOffPendingMark(walkthroughId: string, tempId: string) {
  waitingHere.delete(tempId);
  markRows.change(walkthroughId, (rows) =>
    rows.flatMap((row) => (row.tempId !== tempId ? [row] : row.maybeSent ? [{ ...row, takenOff: true as const }] : [])),
  );
}

export function dropPendingMark(walkthroughId: string, tempId: string) {
  waitingHere.delete(tempId);
  markRows.change(walkthroughId, (rows) => rows.filter((row) => row.tempId !== tempId));
}

export function isPendingMarkId(walkthroughId: string, annotationId: string) {
  return listPendingMarks(walkthroughId).some((row) => row.tempId === annotationId);
}

/** True while a new mark still has to go up or come off: a live answer must not show it. */
export function isMarkNotSettled(walkthroughId: string, annotationId: string) {
  return markRows.list(walkthroughId).some((row) => row.input.annotationId === annotationId);
}

/**
 * New marks whose save has no answer yet, by stand-in id: kept here while the
 * page is put away. Each goes up under its own mutation id, so one that did
 * land is not doubled.
 */
export const marksInFlight = createInFlight<{ walkthroughId: string; tempId: string; mark: () => PendingMark | null }>({
  keep: (items) => {
    for (const { walkthroughId, mark } of items) {
      const now = mark();
      if (now) keepPendingMark(walkthroughId, now);
    }
  },
  drop: (items) => items.forEach(({ walkthroughId, tempId }) => dropPendingMark(walkthroughId, tempId)),
});

export type SavedMark = Extract<CreateAnnotationResult, { ok: true }>["annotation"];

/**
 * A timeout (the 18s server give-up, 20s client give-up, 504, or DB statement
 * timeout) may still land in the database. Keep the queued item so a retry
 * replays the same annotationId / mutationId idempotently instead of dropping
 * the mark or sending later edits with a stale revision (#611).
 */
export function isRetryableMarkSaveReason(reason: string | null | undefined): boolean {
  if (!reason) return false;
  return /timed?\s*out|statement timeout|etimedout|504|gateway/i.test(reason);
}

/** What the tab that sent waiting work tells the others about the answer. */
export type SentMark = { walkthroughId: string } & (
  | { what: "mark-saved"; mark: PendingMark; saved: SavedMark; edit?: PendingMarkChange }
  | { what: "mark-taken-off"; mark: PendingMark; saved: SavedMark }
  | { what: "mark-refused"; mark: PendingMark; reason: string }
  | { what: "change-saved"; change: PendingMarkChange; rows: SavedRows }
  | { what: "change-refused"; change: PendingMarkChange; reason: string }
);

const sentMarks = createTabLine<SentMark>("walkthru:marks-sent");

/** Hears what became of this walk's waiting marks and edits when another tab sent them. */
export function hearSentMarks(walkthroughId: string, listener: (sent: SentMark) => void): () => void {
  return sentMarks.hear((sent) => {
    if (sent.walkthroughId === walkthroughId) listener(sent);
  });
}

export type FlushMarksEnv = {
  create: (input: CreateAnnotationInput) => Promise<CreateAnnotationResult>;
  /** Answers with the mark's edit when that waits in line as a change of its own. */
  onSaved: (mark: PendingMark, saved: SavedMark) => PendingMarkChange | void;
  onRefused: (mark: PendingMark, reason: string) => void;
  onRetryableFailure?: (mark: PendingMark, reason: string) => void;
  /** Deleted here before its save was answered; its delete goes up next. */
  onTakenOff?: (mark: PendingMark, saved: SavedMark) => void;
};

const running = new Map<string, Promise<number>>();
const rerunMarks = new Set<string>();

/**
 * Sends every pending mark of a walkthrough, oldest first. Resolves with how
 * many landed. One tab sends at a time.
 */
export function flushPendingMarks(walkthroughId: string, env: FlushMarksEnv): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) {
    rerunMarks.add(walkthroughId);
    return current;
  }
  const run = inLine(`walkthru-marks:${walkthroughId}`, async () => {
    let total = 0;
    try {
      do {
        rerunMarks.delete(walkthroughId);
        const { sent, stopped } = await flushOnce(walkthroughId, env);
        total += sent;
        // Asked again while this one was out (the connection came back): the
        // answer that never came doesn't cancel that ask.
        if (stopped && !rerunMarks.has(walkthroughId)) break;
      } while (rerunMarks.has(walkthroughId) || markRows.list(walkthroughId).length > 0);
      return total;
    } finally {
      rerunMarks.delete(walkthroughId);
      running.delete(walkthroughId);
    }
  });
  running.set(walkthroughId, run);
  return run;
}

async function flushOnce(
  walkthroughId: string,
  env: FlushMarksEnv,
): Promise<{ sent: number; stopped: boolean }> {
  let sent = 0;
  // A mark whose drop didn't stick (storage full) would come back first
  // every time; stop rather than send it again and again.
  const handled = new Set<string>();
  while (true) {
    const rows = markRows.list(walkthroughId);
    // One still on its way from this page is only kept in case it closes.
    const next = rows.find((row) => !marksInFlight.has(row.tempId));
    if (!next) return { sent, stopped: rows.length > 0 };
    if (handled.has(next.tempId)) return { sent, stopped: true };
    handled.add(next.tempId);
    if (mayArrive() && !next.maybeSent) {
      markRows.change(walkthroughId, (all) =>
        all.map((row) => (row.tempId === next.tempId ? { ...row, maybeSent: true as const } : row)),
      );
    }
    const result = await orUnreachable(env.create(next.input));
    // Deleted, or brought back, while this was out.
    const mark = markRows.list(walkthroughId).find((row) => row.tempId === next.tempId) ?? next;
    if (isUnreachable(result)) return { sent, stopped: true };
    if (!result.ok && isRetryableMarkSaveReason(result.reason)) {
      env.onRetryableFailure?.(mark, result.reason);
      return { sent, stopped: true };
    }
    if (mark.takenOff) {
      if (result.ok) {
        const { id, revision } = result.annotation;
        keepPendingMarkChange(walkthroughId, {
          mutationId: crypto.randomUUID(),
          operations: [{ type: "delete", annotationId: id, expectedRevision: revision }],
          patches: [{ annotationId: id, stroke: null, revision: revision + 1 }],
        });
        env.onTakenOff?.(mark, result.annotation);
        sent += 1;
      }
      dropPendingMark(walkthroughId, mark.tempId);
      if (result.ok) sentMarks.tell({ walkthroughId, what: "mark-taken-off", mark, saved: result.annotation });
      continue;
    }
    dropPendingMark(walkthroughId, mark.tempId);
    if (result.ok) {
      const edit = env.onSaved(mark, result.annotation) || undefined;
      sentMarks.tell({ walkthroughId, what: "mark-saved", mark, saved: result.annotation, edit });
      sent += 1;
    } else {
      env.onRefused(mark, result.reason);
      sentMarks.tell({ walkthroughId, what: "mark-refused", mark, reason: result.reason });
    }
  }
}

/**
 * Edits to saved marks made with no connection (KAL-688): a move, a restyle,
 * an erase or a delete. Each is kept as the exact change it was (its own
 * mutation id, operations and the revisions it expects), in order, and sent
 * when the connection is back. The server takes a mutation id once, so a
 * resend never applies twice. While a change waits, the mark on screen
 * carries the revision the server will give it (one more per change), so a
 * second offline edit to the same mark lines up behind the first.
 *
 * A change the server refuses (the mark changed elsewhere meanwhile) is
 * dropped; the viewer says so and shows the saved version. One of several marks
 * is halved until only the marks that did change elsewhere are left out.
 */
export type PendingMarkPatch = {
  annotationId: string;
  /** The stroke after the change, or null for a delete. */
  stroke: AnnotationRecord["stroke"] | null;
  revision: number;
  /** The whole mark, when this change brings back one the server has deleted. */
  restored?: AnnotationRecord;
};

export type PendingMarkChange = {
  mutationId: string;
  operations: unknown[];
  patches: PendingMarkPatch[];
};

const changeRows = createLocalRows<PendingMarkChange>({
  prefix: "walkthru:pending-mark-changes:",
  idOf: (row) => row.mutationId,
  isRow: isPendingMarkChange,
});

function isPendingMarkChange(value: unknown): value is PendingMarkChange {
  const row = value as Partial<PendingMarkChange> | null;
  return Boolean(
    row && typeof row.mutationId === "string" && Array.isArray(row.operations) && Array.isArray(row.patches),
  );
}

export function keepPendingMarkChange(walkthroughId: string, change: PendingMarkChange): boolean {
  noteMadeHere(change.mutationId);
  return changeRows.change(walkthroughId, (rows) => [
    ...rows.filter((row) => row.mutationId !== change.mutationId),
    change,
  ]);
}

export function listPendingMarkChanges(walkthroughId: string): PendingMarkChange[] {
  return changeRows.list(walkthroughId);
}

/** The changes that wait for a connection, without the ones only kept in case the page closes. */
function waitingChanges(walkthroughId: string): PendingMarkChange[] {
  const standIns = new Set(markChangesInFlight.standIns(walkthroughId).map((change) => change.mutationId));
  return changeRows.list(walkthroughId).filter((row) => !standIns.has(row.mutationId));
}

export function hasPendingMarkChangeFor(walkthroughId: string, annotationId: string) {
  return waitingChanges(walkthroughId).some((row) => row.patches.some((patch) => patch.annotationId === annotationId));
}

export type UnsentMarkChange = {
  mutationId: string;
  /**
   * What the change does, as things stand. `revisions` is what each mark is at
   * after the changes in line before this one, and takes this one's in.
   */
  row: (revisions: Map<string, number>) => PendingMarkChange | null;
};

/** Edits and deletes of saved marks with no answer yet, by walkthrough, in order. */
export const markChangesInFlight = createInFlight<UnsentMarkChange & { walkthroughId: string }>({
  keep: (items) => {
    const revisions = new Map<string, number>();
    for (const { walkthroughId, row } of items) {
      const change = row(revisions);
      if (change) keepPendingMarkChange(walkthroughId, change);
    }
  },
  drop: (items) => items.forEach(({ walkthroughId, mutationId }) => dropPendingMarkChange(walkthroughId, mutationId)),
});

function dropPendingMarkChange(walkthroughId: string, mutationId: string) {
  changeRows.change(walkthroughId, (rows) => rows.filter((row) => row.mutationId !== mutationId));
}

type SavedRows = Array<{ id: string; revision: number; updatedAt: string; stroke?: unknown }>;

export type MutateResult =
  | { ok: true; annotations: SavedRows }
  | { ok: false; reason: string };

export type FlushMarkChangesEnv = {
  mutate: (input: { walkthroughId: string; mutationId: string; operations: unknown[] }) => Promise<MutateResult>;
  onSaved: (change: PendingMarkChange, rows: SavedRows) => void;
  onRefused: (change: PendingMarkChange, reason: string) => void;
  onRetryableFailure?: (change: PendingMarkChange, reason: string) => void;
};

/** One mark in it is not as this device last saw it; the others may well be. */
const CONFLICT = /changed|unavailable|not found/i;

/** Puts the two halves of a change where it stood in line. */
function halvePendingMarkChange(walkthroughId: string, { mutationId, operations, patches }: PendingMarkChange): boolean {
  const middle = Math.ceil(operations.length / 2);
  const half = (from: number, to?: number): PendingMarkChange => {
    const id = crypto.randomUUID();
    if (isMadeHere(mutationId)) noteMadeHere(id);
    return { mutationId: id, operations: operations.slice(from, to), patches: patches.slice(from, to) };
  };
  return changeRows.change(walkthroughId, (rows) =>
    rows.flatMap((row) => (row.mutationId === mutationId ? [half(0, middle), half(middle)] : [row])),
  );
}

const runningChanges = new Map<string, Promise<number>>();
const rerunChanges = new Set<string>();

/** Sends every waiting mark edit of a walkthrough, in the order they were made. One tab sends at a time. */
export function flushPendingMarkChanges(walkthroughId: string, env: FlushMarkChangesEnv): Promise<number> {
  const current = runningChanges.get(walkthroughId);
  if (current) {
    rerunChanges.add(walkthroughId);
    return current;
  }
  const run = inLine(`walkthru-mark-changes:${walkthroughId}`, async () => {
    let total = 0;
    try {
      do {
        rerunChanges.delete(walkthroughId);
        const { sent, stopped } = await flushChangesOnce(walkthroughId, env);
        total += sent;
        if (stopped && !rerunChanges.has(walkthroughId)) break;
      } while (rerunChanges.has(walkthroughId) || changeRows.list(walkthroughId).length > 0);
      return total;
    } finally {
      rerunChanges.delete(walkthroughId);
      runningChanges.delete(walkthroughId);
    }
  });
  runningChanges.set(walkthroughId, run);
  return run;
}

async function flushChangesOnce(
  walkthroughId: string,
  env: FlushMarkChangesEnv,
): Promise<{ sent: number; stopped: boolean }> {
  let sent = 0;
  const handled = new Set<string>();
  while (true) {
    const [change] = waitingChanges(walkthroughId);
    // Any left are on their way from this page: their own answers settle them.
    if (!change) return { sent, stopped: changeRows.list(walkthroughId).length > 0 };
    if (handled.has(change.mutationId)) return { sent, stopped: true };
    handled.add(change.mutationId);
    const result = await orUnreachable(
      env.mutate({ walkthroughId, mutationId: change.mutationId, operations: change.operations }),
    );
    if (isUnreachable(result)) return { sent, stopped: true };
    if (!result.ok && isRetryableMarkSaveReason(result.reason)) {
      env.onRetryableFailure?.(change, result.reason);
      return { sent, stopped: true };
    }
    if (!result.ok && change.operations.length > 1 && CONFLICT.test(result.reason) &&
      halvePendingMarkChange(walkthroughId, change)) continue;
    dropPendingMarkChange(walkthroughId, change.mutationId);
    if (result.ok) {
      env.onSaved(change, result.annotations);
      sentMarks.tell({ walkthroughId, what: "change-saved", change, rows: result.annotations });
      sent += 1;
    } else {
      env.onRefused(change, result.reason);
      sentMarks.tell({ walkthroughId, what: "change-refused", change, reason: result.reason });
    }
  }
}
