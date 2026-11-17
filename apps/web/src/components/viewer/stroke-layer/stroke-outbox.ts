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

export type FlushMarksEnv = {
  create: (input: CreateAnnotationInput) => Promise<CreateAnnotationResult>;
  onSaved: (mark: PendingMark, saved: SavedMark) => void;
  onRefused: (mark: PendingMark, reason: string) => void;
};

const running = new Map<string, Promise<number>>();

/** Sends every pending mark of a walkthrough, oldest first. Resolves with how many landed. */
export function flushPendingMarks(walkthroughId: string, env: FlushMarksEnv): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) return current;
  const run = flushOnce(walkthroughId, env).finally(() => running.delete(walkthroughId));
  running.set(walkthroughId, run);
  return run;
}

async function flushOnce(walkthroughId: string, env: FlushMarksEnv): Promise<number> {
  let sent = 0;
  for (const mark of readAll(walkthroughId)) {
    // Deleted on this device since the run started.
    if (!isPendingMarkId(walkthroughId, mark.tempId)) continue;
    const result = await orUnreachable(env.create(mark.input));
    if (isUnreachable(result)) break;
    dropPendingMark(walkthroughId, mark.tempId);
    if (result.ok) {
      env.onSaved(mark, result.annotation);
      sent += 1;
    } else {
      env.onRefused(mark, result.reason);
    }
  }
  return sent;
}
