import type { CreateAnnotationInput, CreateAnnotationResult } from "@/app/actions/annotation-actions";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
import type { AnnotationRecord } from "@/lib/walkthroughs";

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
};

const KEY_PREFIX = "walkthru:pending-marks:";

function storageKey(walkthroughId: string) {
  return `${KEY_PREFIX}${walkthroughId}`;
}

function readAll(walkthroughId: string): PendingMark[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(walkthroughId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingMark[]).filter(isPendingMark) : [];
  } catch {
    return [];
  }
}

function writeAll(walkthroughId: string, rows: PendingMark[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (rows.length === 0) window.localStorage.removeItem(storageKey(walkthroughId));
    else window.localStorage.setItem(storageKey(walkthroughId), JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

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

/** Keeps a mark to send later. False when this device can't keep it. */
export function keepPendingMark(walkthroughId: string, mark: PendingMark): boolean {
  const rows = readAll(walkthroughId).filter((row) => row.tempId !== mark.tempId);
  return writeAll(walkthroughId, [...rows, mark]);
}

export function listPendingMarks(walkthroughId: string): PendingMark[] {
  return readAll(walkthroughId);
}

export function dropPendingMark(walkthroughId: string, tempId: string) {
  const rows = readAll(walkthroughId);
  const next = rows.filter((row) => row.tempId !== tempId);
  if (next.length !== rows.length) writeAll(walkthroughId, next);
}

export function isPendingMarkId(walkthroughId: string, annotationId: string) {
  return readAll(walkthroughId).some((row) => row.tempId === annotationId);
}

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

export type FlushMarksEnv = {
  create: (input: CreateAnnotationInput) => Promise<CreateAnnotationResult>;
  onSaved: (mark: PendingMark, saved: SavedMark) => void;
  onRefused: (mark: PendingMark, reason: string) => void;
  onRetryableFailure?: (mark: PendingMark, reason: string) => void;
};

const running = new Map<string, Promise<number>>();
const rerunMarks = new Set<string>();

/** Sends every pending mark of a walkthrough, oldest first. Resolves with how many landed. */
export function flushPendingMarks(walkthroughId: string, env: FlushMarksEnv): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) {
    rerunMarks.add(walkthroughId);
    return current;
  }
  const run = (async () => {
    let total = 0;
    try {
      do {
        rerunMarks.delete(walkthroughId);
        const { sent, stopped } = await flushOnce(walkthroughId, env);
        total += sent;
        if (stopped) break;
      } while (rerunMarks.has(walkthroughId) || readAll(walkthroughId).length > 0);
      return total;
    } finally {
      rerunMarks.delete(walkthroughId);
      running.delete(walkthroughId);
    }
  })();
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
    const [mark] = readAll(walkthroughId);
    if (!mark) return { sent, stopped: false };
    if (handled.has(mark.tempId)) return { sent, stopped: true };
    handled.add(mark.tempId);
    const result = await orUnreachable(env.create(mark.input));
    if (isUnreachable(result)) return { sent, stopped: true };
    if (!result.ok && isRetryableMarkSaveReason(result.reason)) {
      env.onRetryableFailure?.(mark, result.reason);
      return { sent, stopped: true };
    }
    dropPendingMark(walkthroughId, mark.tempId);
    if (result.ok) {
      env.onSaved(mark, result.annotation);
      sent += 1;
    } else {
      env.onRefused(mark, result.reason);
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
 * dropped; the viewer says so and a reload shows the saved version.
 */
export type PendingMarkPatch = {
  annotationId: string;
  /** The stroke after the change, or null for a delete. */
  stroke: AnnotationRecord["stroke"] | null;
  revision: number;
};

export type PendingMarkChange = {
  mutationId: string;
  operations: unknown[];
  patches: PendingMarkPatch[];
};

const CHANGES_PREFIX = "walkthru:pending-mark-changes:";

function readChanges(walkthroughId: string): PendingMarkChange[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${CHANGES_PREFIX}${walkthroughId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? (parsed as PendingMarkChange[]).filter(
          (row) => row && typeof row.mutationId === "string" && Array.isArray(row.operations) && Array.isArray(row.patches),
        )
      : [];
  } catch {
    return [];
  }
}

function writeChanges(walkthroughId: string, rows: PendingMarkChange[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = `${CHANGES_PREFIX}${walkthroughId}`;
    if (rows.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function keepPendingMarkChange(walkthroughId: string, change: PendingMarkChange): boolean {
  const rows = readChanges(walkthroughId).filter((row) => row.mutationId !== change.mutationId);
  return writeChanges(walkthroughId, [...rows, change]);
}

export function listPendingMarkChanges(walkthroughId: string): PendingMarkChange[] {
  return readChanges(walkthroughId);
}

export function hasPendingMarkChangeFor(walkthroughId: string, annotationId: string) {
  return readChanges(walkthroughId).some((row) => row.patches.some((patch) => patch.annotationId === annotationId));
}

function dropPendingMarkChange(walkthroughId: string, mutationId: string) {
  writeChanges(
    walkthroughId,
    readChanges(walkthroughId).filter((row) => row.mutationId !== mutationId),
  );
}

export type MutateResult =
  | { ok: true; annotations: Array<{ id: string; revision: number; updatedAt: string; stroke?: unknown }> }
  | { ok: false; reason: string };

export type FlushMarkChangesEnv = {
  mutate: (input: { walkthroughId: string; mutationId: string; operations: unknown[] }) => Promise<MutateResult>;
  onSaved: (change: PendingMarkChange, rows: Extract<MutateResult, { ok: true }>["annotations"]) => void;
  onRefused: (change: PendingMarkChange, reason: string) => void;
  onRetryableFailure?: (change: PendingMarkChange, reason: string) => void;
};

const runningChanges = new Map<string, Promise<number>>();
const rerunChanges = new Set<string>();

/** Sends every waiting mark edit of a walkthrough, in the order they were made. */
export function flushPendingMarkChanges(walkthroughId: string, env: FlushMarkChangesEnv): Promise<number> {
  const current = runningChanges.get(walkthroughId);
  if (current) {
    rerunChanges.add(walkthroughId);
    return current;
  }
  const run = (async () => {
    let total = 0;
    try {
      do {
        rerunChanges.delete(walkthroughId);
        const { sent, stopped } = await flushChangesOnce(walkthroughId, env);
        total += sent;
        if (stopped) break;
      } while (rerunChanges.has(walkthroughId) || readChanges(walkthroughId).length > 0);
      return total;
    } finally {
      rerunChanges.delete(walkthroughId);
      runningChanges.delete(walkthroughId);
    }
  })();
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
    const [change] = readChanges(walkthroughId);
    if (!change) return { sent, stopped: false };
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
    dropPendingMarkChange(walkthroughId, change.mutationId);
    if (result.ok) {
      env.onSaved(change, result.annotations);
      sent += 1;
    } else {
      env.onRefused(change, result.reason);
    }
  }
}
