// annotation-history.ts — pure inverse-action engine for the viewer undo/redo
// stack. Ported from Survey's annotationLocalHistory.js (diff/invert/apply,
// owner-filtered, 100-cap) and generalized to the record shapes the stroke
// layer already mutates. Only the inverse-action lane is ported; the legacy
// full-snapshot lane and the four-stack interleave are intentionally dropped.
//
// The engine is framework-free: it knows nothing about server actions or React.
// A command carries an `action` (what the user did) and its `inverse` (the
// action that undoes it). undo() plays the inverse; redo() replays the action.
// Replaying either happens through injected primitives (see use-undo-stack.ts).

import type { AnnotationRecord } from "@/lib/walkthroughs";

/** How many commands the stack retains before dropping the oldest. */
export const UNDO_HISTORY_CAP = 100;

// A single reversible annotation mutation. `record` snapshots hold the full
// AnnotationRecord so a delete can be undone by recreating the exact row
// (id-stable restore) and an update can be reverted to prior geometry.
export type AnnotationHistoryAction =
  | { type: "create"; record: AnnotationRecord }
  | { type: "delete"; record: AnnotationRecord }
  | { type: "update"; before: AnnotationRecord; after: AnnotationRecord }
  // Grouped mutations that undo as ONE keystroke: erase sweeps, multi-delete,
  // and multi-stroke transforms. Each member is either an atomic replace of
  // `removed` rows by `added` rows (erase = 1 removed → N added; plain delete =
  // N removed, 0 added), or an `updated` before/after pair (a moved/resized/
  // rotated stroke). A member uses one shape or the other.
  | {
      type: "batch";
      members: Array<BatchMember>;
    };

export type BatchMember =
  | { removed: AnnotationRecord[]; added: AnnotationRecord[] }
  | { updated: { before: AnnotationRecord; after: AnnotationRecord } };

function isUpdateMember(
  member: BatchMember,
): member is { updated: { before: AnnotationRecord; after: AnnotationRecord } } {
  return "updated" in member;
}

// A stack entry: the forward action plus its precomputed inverse. Keeping both
// avoids re-deriving the inverse on every undo and lets redo replay the exact
// forward action after an undo.
export type AnnotationHistoryCommand = {
  action: AnnotationHistoryAction;
  inverse: AnnotationHistoryAction;
};

/**
 * Author id resolver for records. AnnotationRecord doesn't carry an owner
 * column (the read-model API only returns the current user's rows, and
 * optimistic records are authored locally), so with no explicit authorId every
 * record is treated as own. The signature mirrors Survey's owner filter so a
 * future collab lane can supply real author ids without reshaping the engine.
 */
export function recordAuthorId(record: AnnotationRecord): string | null {
  const meta = record as { authorId?: unknown; owner_id?: unknown };
  if (typeof meta.authorId === "string") return meta.authorId;
  if (typeof meta.owner_id === "string") return meta.owner_id;
  return null;
}

function isOwnRecord(record: AnnotationRecord, userId: string | null): boolean {
  if (!userId) return true;
  const authorId = recordAuthorId(record);
  return !authorId || authorId === userId;
}

/**
 * True when every record an action touches belongs to `userId`. A collab lane
 * would use this to keep another user's edits out of the local stack; today it
 * is a no-op guard (all records are own) kept so author-scoping is wired from
 * day one rather than retrofitted (audit §5, cross-cutting realtime note).
 */
export function actionBelongsToAuthor(
  action: AnnotationHistoryAction,
  userId: string | null,
): boolean {
  if (!userId) return true;
  switch (action.type) {
    case "create":
    case "delete":
      return isOwnRecord(action.record, userId);
    case "update":
      return (
        isOwnRecord(action.before, userId) && isOwnRecord(action.after, userId)
      );
    case "batch":
      return action.members.every((member) =>
        isUpdateMember(member)
          ? isOwnRecord(member.updated.before, userId) &&
            isOwnRecord(member.updated.after, userId)
          : member.removed.every((r) => isOwnRecord(r, userId)) &&
            member.added.every((r) => isOwnRecord(r, userId)),
      );
  }
}

/** Compute the action that undoes `action`. */
export function invertAnnotationHistoryAction(
  action: AnnotationHistoryAction,
): AnnotationHistoryAction {
  switch (action.type) {
    case "create":
      return { type: "delete", record: action.record };
    case "delete":
      return { type: "create", record: action.record };
    case "update":
      return { type: "update", before: action.after, after: action.before };
    case "batch":
      // Invert each member; the group as a whole still undoes in one command.
      // Replace members swap removed/added; update members swap before/after.
      return {
        type: "batch",
        members: action.members.map((member) =>
          isUpdateMember(member)
            ? {
                updated: {
                  before: member.updated.after,
                  after: member.updated.before,
                },
              }
            : { removed: member.added, added: member.removed },
        ),
      };
  }
}

/** Build a stack command (action + precomputed inverse) from a forward action. */
export function commandFor(
  action: AnnotationHistoryAction,
): AnnotationHistoryCommand {
  return { action, inverse: invertAnnotationHistoryAction(action) };
}

/**
 * The undo/redo stacks. Immutable value object; every mutation returns a new
 * instance so React state updates stay referentially honest.
 */
export type AnnotationHistoryState = {
  readonly past: readonly AnnotationHistoryCommand[];
  readonly future: readonly AnnotationHistoryCommand[];
};

export const EMPTY_HISTORY: AnnotationHistoryState = {
  past: [],
  future: [],
};

/**
 * Record a new command. Clears the redo stack (a fresh edit forks history) and
 * caps the past stack at UNDO_HISTORY_CAP, dropping the oldest entries.
 */
export function pushHistory(
  state: AnnotationHistoryState,
  command: AnnotationHistoryCommand,
): AnnotationHistoryState {
  const past = [...state.past, command];
  const trimmed =
    past.length > UNDO_HISTORY_CAP
      ? past.slice(past.length - UNDO_HISTORY_CAP)
      : past;
  return { past: trimmed, future: [] };
}

/**
 * Pop the most-recent command off the past stack for undo. Returns the command
 * to replay (its inverse) and the next state with that command moved onto the
 * future stack. Null when there is nothing to undo.
 */
export function popForUndo(
  state: AnnotationHistoryState,
): { command: AnnotationHistoryCommand; next: AnnotationHistoryState } | null {
  if (state.past.length === 0) return null;
  const command = state.past[state.past.length - 1]!;
  return {
    command,
    next: {
      past: state.past.slice(0, -1),
      future: [command, ...state.future],
    },
  };
}

/**
 * Pop the most-recent undone command off the future stack for redo. Returns the
 * command to replay (its forward action) and the next state with that command
 * moved back onto the past stack. Null when there is nothing to redo.
 */
export function popForRedo(
  state: AnnotationHistoryState,
): { command: AnnotationHistoryCommand; next: AnnotationHistoryState } | null {
  if (state.future.length === 0) return null;
  const command = state.future[0]!;
  return {
    command,
    next: {
      past: [...state.past, command],
      future: state.future.slice(1),
    },
  };
}

export function canUndo(state: AnnotationHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: AnnotationHistoryState): boolean {
  return state.future.length > 0;
}
