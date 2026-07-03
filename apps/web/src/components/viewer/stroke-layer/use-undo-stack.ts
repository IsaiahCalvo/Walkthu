"use client";

// use-undo-stack.ts — the viewer's single undo/redo stack over every annotation
// mutation (strokes, shapes, partial-erase replacements, transforms, deletes).
//
// Every reversible mutation records a command through commit(). undo() replays
// the command's inverse; redo() replays its forward action. Both replay through
// an injected `applyAction` that drives the SAME optimistic primitives + server
// actions the live tools use, so an undone create tombstones exactly like a
// manual erase and an undone delete recreates the row id-stably.
//
// Failure semantics (audit §5.6): if a replay's server write fails, applyAction
// rolls the optimistic state back and reports { ok: false }; the stack then
// PARKS the command back where it came from (past for a failed undo, future for
// a failed redo) so the local stack and the database never silently diverge.

import { useCallback, useRef, useState } from "react";
import {
  EMPTY_HISTORY,
  actionBelongsToAuthor,
  canRedo as canRedoState,
  canUndo as canUndoState,
  commandFor,
  popForRedo,
  popForUndo,
  pushHistory,
  type AnnotationHistoryAction,
  type AnnotationHistoryState,
} from "./annotation-history";

export type ApplyActionResult = { ok: boolean };

// Replays one action (forward for redo, inverse for undo) against optimistic
// state + the server. MUST roll its own optimistic changes back and resolve
// { ok: false } on any server failure — the stack relies on that to park the
// command instead of leaving state and DB diverged.
export type ApplyAction = (
  action: AnnotationHistoryAction,
) => Promise<ApplyActionResult>;

export function useUndoStack({
  applyAction,
  currentUserId = null,
}: {
  applyAction: ApplyAction;
  /** When set, only actions authored by this user enter the stack. */
  currentUserId?: string | null;
}) {
  const [history, setHistory] = useState<AnnotationHistoryState>(EMPTY_HISTORY);
  // A ref mirror so undo()/redo() read the freshest stack even when several
  // keystrokes fire before React flushes the setState. setBoth() is the only
  // writer of `history` and keeps this ref in sync, so no render-time
  // assignment is needed.
  const historyRef = useRef(history);
  // Guards re-entrancy: an in-flight undo/redo must finish (and park on
  // failure) before the next one starts, or the stacks race.
  const busyRef = useRef(false);

  const setBoth = useCallback((next: AnnotationHistoryState) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  // Record a completed mutation. The caller has already applied it (drew the
  // stroke, ran the erase); commit() only remembers how to reverse it.
  const commit = useCallback(
    (action: AnnotationHistoryAction) => {
      if (!actionBelongsToAuthor(action, currentUserId)) return;
      setBoth(pushHistory(historyRef.current, commandFor(action)));
    },
    [currentUserId, setBoth],
  );

  const undo = useCallback(async () => {
    if (busyRef.current) return;
    const popped = popForUndo(historyRef.current);
    if (!popped) return;
    busyRef.current = true;
    // Move the command to the future stack up front so canUndo/canRedo reflect
    // the in-flight state; park it back on failure.
    setBoth(popped.next);
    try {
      const result = await applyActionSafely(applyAction, popped.command.inverse);
      if (!result.ok) {
        // Server write failed and applyAction already rolled its optimistic
        // change back — return the command to the past stack so the user can
        // retry and the DB/stack stay consistent.
        setBoth(parkOnPast(historyRef.current, popped.command));
      }
    } finally {
      busyRef.current = false;
    }
  }, [applyAction, setBoth]);

  const redo = useCallback(async () => {
    if (busyRef.current) return;
    const popped = popForRedo(historyRef.current);
    if (!popped) return;
    busyRef.current = true;
    setBoth(popped.next);
    try {
      const result = await applyActionSafely(applyAction, popped.command.action);
      if (!result.ok) {
        setBoth(parkOnFuture(historyRef.current, popped.command));
      }
    } finally {
      busyRef.current = false;
    }
  }, [applyAction, setBoth]);

  // Clear on walkthrough switch — the stack is per-walkthrough.
  const reset = useCallback(() => setBoth(EMPTY_HISTORY), [setBoth]);

  return {
    commit,
    undo,
    redo,
    reset,
    canUndo: canUndoState(history),
    canRedo: canRedoState(history),
  };
}

// applyAction's contract (see ApplyAction above) is to resolve { ok: false } on
// failure, never to reject. The live bridge honors that by catching its server
// actions. This is the belt to that suspenders: if any applyAction ever DOES
// reject, treat it as a failed result so the command still parks (canRedo stays
// honest) instead of the rejection escaping as an unhandled promise and leaving
// the command stranded on the wrong stack. Without it, a throwing applyAction
// would skip the park path and diverge the stack from the DB (audit §5.6).
async function applyActionSafely(
  applyAction: ApplyAction,
  action: AnnotationHistoryAction,
): Promise<ApplyActionResult> {
  try {
    return await applyAction(action);
  } catch {
    return { ok: false };
  }
}

// Park a failed-undo command back on the past stack (top), removing it from the
// future stack it was moved to. Keeps the redo order intact for the rest.
function parkOnPast(
  state: AnnotationHistoryState,
  command: AnnotationHistoryState["future"][number],
): AnnotationHistoryState {
  return {
    past: [...state.past, command],
    future: state.future.filter((c) => c !== command),
  };
}

// Park a failed-redo command back on the future stack (front), removing it from
// the past stack it was moved to.
function parkOnFuture(
  state: AnnotationHistoryState,
  command: AnnotationHistoryState["past"][number],
): AnnotationHistoryState {
  return {
    past: state.past.filter((c) => c !== command),
    future: [command, ...state.future],
  };
}
