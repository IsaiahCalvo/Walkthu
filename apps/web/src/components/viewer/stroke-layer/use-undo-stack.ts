"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  emptyAnnotationHistory,
  entryForCommand,
  popHistory,
  pushConfirmedHistory,
  replaceFrontFuture,
  replaceTopPast,
  type AnnotationHistoryCommand,
  type AnnotationHistoryEntry,
  type AnnotationHistoryState,
} from "./annotation-history";
import {
  useAnnotationMutationGate,
  type AnnotationMutationGate,
} from "./use-annotation-mutation-gate";

export type HistoryReplayResult<TPayload> =
  | { ok: true; command: AnnotationHistoryCommand<TPayload> | null }
  /** `gone`: what it would change is no longer as it left it, so it can never run. */
  | { ok: false; gone?: true };

export function useUndoStack<TPayload>({
  walkthroughId,
  ownsActiveViewer,
  apply,
  mutationGate,
  beforeReplay,
  show,
}: {
  walkthroughId: string;
  ownsActiveViewer: boolean;
  apply: (
    direction: "undo" | "redo",
    command: AnnotationHistoryCommand<TPayload>,
  ) => Promise<HistoryReplayResult<TPayload>>;
  mutationGate?: AnnotationMutationGate;
  beforeReplay?: () => void;
  /**
   * Shows a step before its turn to be saved, or with `back` takes it off the
   * page again. False when this kind of step can't be shown early.
   */
  show?: (
    direction: "undo" | "redo",
    command: AnnotationHistoryCommand<TPayload>,
    back: boolean,
  ) => boolean;
}) {
  const scopeKey = ownsActiveViewer ? walkthroughId : null;
  const scopeEpoch = useMemo(() => ({ scopeKey }), [scopeKey]);
  const [snapshot, setSnapshot] = useState<{
    scopeKey: string | null;
    scopeEpoch: object;
    history: AnnotationHistoryState<TPayload>;
    busy: boolean;
  }>(() => ({
    scopeKey,
    scopeEpoch,
    history: emptyAnnotationHistory(),
    busy: false,
  }));
  const historyRef = useRef(snapshot.history);
  const busyRef = useRef(false);
  const pendingReplayRef = useRef<{
    directions: ("undo" | "redo")[];
    scopeKey: string;
    scopeEpoch: object;
  } | null>(null);
  // What came in while an Undo or Redo was running, in the order it came: steps
  // that were saved, and more presses. Each takes its turn after it.
  const waitingRef = useRef<
    Array<
      | { commit: () => void }
      | {
          direction: "undo" | "redo";
          behindMarks: boolean;
          done: () => void;
          /** The step the page shows already, though its save still waits. */
          shown: AnnotationHistoryCommand<TPayload> | null;
        }
    >
  >([]);
  const runningRef = useRef<{
    direction: "undo" | "redo";
    entry: AnnotationHistoryEntry<TPayload>;
  } | null>(null);
  const showRef = useRef(show);
  // The step a press in line will come to, if every press before it is shown.
  const stepInLine = useCallback((direction: "undo" | "redo"): AnnotationHistoryCommand<TPayload> | null => {
    if (!runningRef.current) return null;
    let state = historyRef.current;
    const pass = (way: "undo" | "redo", entry: AnnotationHistoryEntry<TPayload>) => {
      state = way === "undo"
        ? { past: state.past, future: [entry, ...state.future] }
        : { past: [...state.past, entry], future: state.future };
    };
    pass(runningRef.current.direction, runningRef.current.entry);
    for (const waiting of waitingRef.current) {
      if ("commit" in waiting || !waiting.shown) return null;
      const popped = popHistory(state, waiting.direction);
      if (!popped) return null;
      state = popped.next;
      pass(waiting.direction, popped.entry);
    }
    return popHistory(state, direction)?.entry.command ?? null;
  }, []);
  const takeOffShown = useCallback(() => {
    let any = false;
    for (const waiting of [...waitingRef.current].reverse()) {
      if ("commit" in waiting || !waiting.shown) continue;
      showRef.current?.(waiting.direction, waiting.shown, true);
      waiting.shown = null;
      any = true;
    }
    return any;
  }, []);
  const replayRef = useRef<
    (direction: "undo" | "redo", ownTurn?: boolean) => Promise<void>
  >(async () => {});
  const localMutationGate = useAnnotationMutationGate();
  const gate = mutationGate ?? localMutationGate;
  const renderedScopeKeyRef = useRef(scopeKey);
  const renderedScopeEpochRef = useRef(scopeEpoch);
  const mountedRef = useRef(true);

  if (snapshot.scopeEpoch !== scopeEpoch) {
    const empty = emptyAnnotationHistory<TPayload>();
    setSnapshot({
      scopeKey,
      scopeEpoch,
      history: empty,
      busy: false,
    });
  }

  const replaceHistory = useCallback(
    (next: AnnotationHistoryState<TPayload>, epoch: object) => {
      historyRef.current = next;
      setSnapshot({
        scopeKey: renderedScopeKeyRef.current,
        scopeEpoch: epoch,
        history: next,
        busy: busyRef.current,
      });
    },
    [],
  );

  useLayoutEffect(() => {
    renderedScopeKeyRef.current = scopeKey;
    renderedScopeEpochRef.current = scopeEpoch;
    mountedRef.current = true;
    historyRef.current = emptyAnnotationHistory();
    busyRef.current = false;
    pendingReplayRef.current = null;
    return () => {
      mountedRef.current = false;
      historyRef.current = emptyAnnotationHistory();
      busyRef.current = false;
      pendingReplayRef.current = null;
      runningRef.current = null;
      takeOffShown();
      for (const waiting of waitingRef.current.splice(0)) {
        if ("done" in waiting) waiting.done();
      }
    };
  }, [scopeEpoch, scopeKey, takeOffShown]);

  useLayoutEffect(() => {
    return gate.onRelease?.(() => {
      const key = renderedScopeKeyRef.current;
      const epoch = renderedScopeEpochRef.current;
      queueMicrotask(() => {
        const pending = pendingReplayRef.current;
        // More marks are still in line: the undo waits for the last of them.
        if (!pending || gate.hasWaiting()) return;
        // If the released mutation did not commit a history step (e.g. create or
        // update failed and rolled back), drop the queued undo so we never undo
        // an older step the user did not target.
        if (pending.scopeKey === key && pending.scopeEpoch === epoch) {
          pendingReplayRef.current = null;
        }
      });
    });
  }, [gate]);

  const schedulePendingReplayIfReady = useCallback(() => {
    const pending = pendingReplayRef.current;
    if (
      !pending ||
      gate.isBusy() ||
      gate.hasWaiting() ||
      pending.scopeKey !== scopeKey ||
      pending.scopeEpoch !== scopeEpoch
    ) {
      return;
    }
    pendingReplayRef.current = null;
    queueMicrotask(() => {
      if (
        !mountedRef.current ||
        renderedScopeKeyRef.current !== scopeKey ||
        renderedScopeEpochRef.current !== scopeEpoch
      ) {
        return;
      }
      // The first one starts now, and the others wait for it in line.
      for (const direction of pending.directions) void replayRef.current(direction);
    });
  }, [gate, scopeEpoch, scopeKey]);

  const commit = useCallback(
    (
      command: AnnotationHistoryCommand<TPayload>,
      options?: {
        /** Steps that do not use the annotation mutation gate (node edits). */
        ignoreMutationGate?: boolean;
        /**
         * Folds this command into the newest step when it returns one, so one
         * gesture that saves in several requests stays one undo step.
         */
        merge?: (
          top: AnnotationHistoryCommand<TPayload>,
        ) => AnnotationHistoryCommand<TPayload> | null;
      },
    ) => {
      if (busyRef.current) {
        waitingRef.current.push({
          commit: () =>
            commitRef.current(command, { ...options, ignoreMutationGate: true }),
        });
        return;
      }
      if (
        scopeKey === null ||
        !mountedRef.current ||
        renderedScopeKeyRef.current !== scopeKey ||
        renderedScopeEpochRef.current !== scopeEpoch ||
        (!options?.ignoreMutationGate && gate.isBusy()) ||
        command.walkthroughId !== scopeKey
      ) {
        console.warn("[history] a step was not kept", {
          viewer: scopeKey !== null && renderedScopeKeyRef.current === scopeKey && renderedScopeEpochRef.current === scopeEpoch,
          mounted: mountedRef.current,
          saving: gate.isBusy(),
        });
        return;
      }
      if (snapshot.scopeEpoch !== scopeEpoch) {
        historyRef.current = emptyAnnotationHistory();
      }
      const current = historyRef.current;
      const top = current.past[current.past.length - 1];
      const merged =
        top && current.future.length === 0 && options?.merge
          ? options.merge(top.command)
          : null;
      if (merged && merged.walkthroughId === scopeKey) {
        replaceHistory(
          pushConfirmedHistory(
            { past: current.past.slice(0, -1), future: [] },
            merged,
          ),
          scopeEpoch,
        );
        schedulePendingReplayIfReady();
        return;
      }
      replaceHistory(pushConfirmedHistory(current, command), scopeEpoch);
      schedulePendingReplayIfReady();
    },
    [
      gate,
      replaceHistory,
      schedulePendingReplayIfReady,
      scopeEpoch,
      scopeKey,
      snapshot.scopeEpoch,
    ],
  );

  const commitRef = useRef(commit);
  useLayoutEffect(() => {
    commitRef.current = commit;
  }, [commit]);

  const reconcile = useCallback(
    (
      mapCommand: (
        command: AnnotationHistoryCommand<TPayload>,
      ) => AnnotationHistoryCommand<TPayload> | null,
    ) => {
      if (
        scopeKey === null ||
        !mountedRef.current ||
        renderedScopeKeyRef.current !== scopeKey ||
        renderedScopeEpochRef.current !== scopeEpoch
      ) {
        return;
      }
      const current = historyRef.current;
      let changed = false;
      const mapEntries = (
        entries: readonly (typeof current.past)[number][],
      ) =>
        entries.flatMap((entry) => {
          const mapped = mapCommand(entry.command);
          if (!mapped) {
            changed = true;
            return [];
          }
          if (mapped === entry.command || mapped.walkthroughId !== scopeKey) {
            return [entry];
          }
          const nextEntry = entryForCommand(mapped);
          if (!nextEntry) return [entry];
          changed = true;
          return [nextEntry];
        });
      const nextPast = mapEntries(current.past);
      const nextFuture = mapEntries(current.future);
      if (!changed) return;
      replaceHistory({ past: nextPast, future: nextFuture }, scopeEpoch);
    },
    [replaceHistory, scopeEpoch, scopeKey],
  );

  const replay = useCallback(
    async (direction: "undo" | "redo", ownTurn = false) => {
      if (scopeKey === null) return;
      if (busyRef.current) {
        // A press while the one before it is still saving is never lost.
        // Its step shows at once, where it can: on a slow connection five
        // presses took as long as five saves to be seen.
        const step = stepInLine(direction);
        const shown = step && showRef.current?.(direction, step, false) ? step : null;
        await new Promise<void>((done) => {
          waitingRef.current.push({ direction, behindMarks: gate.hasWaiting(), done, shown });
        });
        return;
      }
      if (gate.isBusy() || (gate.hasWaiting() && !ownTurn)) {
        // Queue an undo pressed while an optimistic annotation mutation is still
        // saving so it drains immediately once that mutation commits its step.
        // A new step leaves nothing to redo, so a redo only counts after an undo.
        const pending = pendingReplayRef.current;
        if (pending?.scopeKey === scopeKey && pending.scopeEpoch === scopeEpoch) {
          pending.directions.push(direction);
        } else if (direction === "undo") {
          pendingReplayRef.current = { directions: [direction], scopeKey, scopeEpoch };
        }
        return;
      }
      pendingReplayRef.current = null;
      if (snapshot.scopeEpoch !== scopeEpoch) historyRef.current = emptyAnnotationHistory();
      const popped = popHistory(historyRef.current, direction);
      if (!popped || popped.entry.command.walkthroughId !== scopeKey) return;
      if (!gate.tryAcquire()) return;
      busyRef.current = true;
      runningRef.current = { direction, entry: popped.entry };
      const replayScopeKey = scopeKey;
      const replayScopeEpoch = scopeEpoch;
      replaceHistory(popped.next, replayScopeEpoch);
      let result: HistoryReplayResult<TPayload> = { ok: false };
      try {
        beforeReplay?.();
        result = await apply(direction, popped.entry.command);
      } catch {
        result = { ok: false };
      }
      gate.release();
      busyRef.current = false;
      runningRef.current = null;
      if (
        !mountedRef.current ||
        replayScopeKey !== renderedScopeKeyRef.current ||
        replayScopeEpoch !== renderedScopeEpochRef.current
      ) {
        return;
      }
      const updatedEntry =
        result.ok &&
        result.command &&
        result.command.walkthroughId === replayScopeKey
          ? entryForCommand(result.command)
          : null;
      const current = historyRef.current;
      if (result.ok) {
        replaceHistory(
          updatedEntry
            ? direction === "undo"
              ? replaceFrontFuture(current, updatedEntry)
              : replaceTopPast(current, updatedEntry)
            : current,
          replayScopeEpoch,
        );
      } else if (!result.gone) {
        replaceHistory(
          direction === "undo"
            ? replaceTopPast(current, popped.entry)
            : replaceFrontFuture(current, popped.entry),
          replayScopeEpoch,
        );
      }
      // This one failed, so what was shown behind it comes off, newest first,
      // and then this step's own marks stand as they were before it.
      if (!result.ok && takeOffShown()) showRef.current?.(direction, popped.entry.command, true);
      for (;;) {
        const waiting = waitingRef.current.shift();
        if (!waiting) return;
        if ("commit" in waiting) {
          waiting.commit();
        } else if (!result.ok) {
          // The person was told this one failed: go no further back unseen.
          waiting.done();
        } else {
          // Marks drawn after this press must not get in before it.
          void replayRef.current(waiting.direction, !waiting.behindMarks).then(waiting.done);
          if (busyRef.current) {
            // It put its marks where this one step leaves them. One that the
            // presses behind it change too must not jump back there meanwhile.
            for (const next of waitingRef.current) {
              if (!("commit" in next) && next.shown) showRef.current?.(next.direction, next.shown, false);
            }
            return;
          }
          // It did not run after all.
          if (waiting.shown) showRef.current?.(waiting.direction, waiting.shown, true);
        }
      }
    },
    [
      apply,
      beforeReplay,
      gate,
      replaceHistory,
      scopeEpoch,
      scopeKey,
      snapshot.scopeEpoch,
      stepInLine,
      takeOffShown,
    ],
  );

  useLayoutEffect(() => {
    replayRef.current = replay;
    showRef.current = show;
  }, [replay, show]);

  const visible =
    snapshot.scopeEpoch === scopeEpoch
      ? snapshot
      : {
          scopeKey,
          history: emptyAnnotationHistory<TPayload>(),
          busy: false,
        };

  return {
    commit,
    reconcile,
    undo: useCallback(() => replay("undo"), [replay]),
    redo: useCallback(() => replay("redo"), [replay]),
    canUndo: scopeKey !== null && visible.history.past.length > 0,
    canRedo: scopeKey !== null && visible.history.future.length > 0,
    busy: visible.busy,
  };
}
