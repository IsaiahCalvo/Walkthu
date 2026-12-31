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

/** A change on the page whose save has not made its undo step yet. */
export type StepBeingSaved = {
  /** Changes with the same group end up in one undo step. */
  groupId: string | null;
  /** Shows the page as if this change were undone, or with false as it is. */
  showUndone: (undone: boolean) => void;
};

/** Undo pressed while a change was still being saved: its place in the line of saves. */
type UndoInLine = {
  directions: ("undo" | "redo")[];
  /** What each Undo in `directions` took off the page already. */
  shown: StepBeingSaved[][];
  scopeEpoch: object;
  /** The line as it was behind this one. */
  asked: number;
  /** Steps made after the presses that no save holds back: they come after these Undos. */
  after: Array<() => void>;
};

export function useUndoStack<TPayload>({
  walkthroughId,
  ownsActiveViewer,
  apply,
  mutationGate,
  beforeReplay,
  beforeWait,
  show,
  shownUndone,
}: {
  walkthroughId: string;
  ownsActiveViewer: boolean;
  apply: (
    direction: "undo" | "redo",
    command: AnnotationHistoryCommand<TPayload>,
  ) => Promise<HistoryReplayResult<TPayload>>;
  mutationGate?: AnnotationMutationGate;
  beforeReplay?: () => void;
  /** An Undo is about to get in line behind the saves: what it is for must be in line first. */
  beforeWait?: () => void;
  /**
   * Shows a step before its turn to be saved, or with `back` takes it off the
   * page again. False when this kind of step can't be shown early.
   */
  show?: (
    direction: "undo" | "redo",
    command: AnnotationHistoryCommand<TPayload>,
    back: boolean,
  ) => boolean;
  /** How to show a step already saved as undone, for an Undo that waits behind a save. */
  shownUndone?: (command: AnnotationHistoryCommand<TPayload>) => StepBeingSaved["showUndone"] | null;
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
  const inLineRef = useRef<UndoInLine | null>(null);
  // Undos waiting behind a save, those with something drawn after them too.
  const linesRef = useRef(new Set<UndoInLine>());
  const beingSavedRef = useRef<StepBeingSaved[]>([]);
  // Those of them that the page shows undone.
  const shownUndoneRef = useRef(new Set<StepBeingSaved>());
  // Steps made so far, and how many there were when the gate was last let go.
  const stepsMadeRef = useRef(0);
  const stepsAtReleaseRef = useRef(0);
  // What came in while an Undo or Redo was running, in the order it came: steps
  // that were saved, and more presses. Each takes its turn after it.
  const waitingRef = useRef<
    Array<
      | { commit: () => void }
      | {
          direction: "undo" | "redo";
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
    (direction: "undo" | "redo", place?: "first" | "holds the gate") => Promise<void>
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
    inLineRef.current = null;
    return () => {
      mountedRef.current = false;
      historyRef.current = emptyAnnotationHistory();
      busyRef.current = false;
      inLineRef.current = null;
      runningRef.current = null;
      takeOffShown();
      for (const waiting of waitingRef.current.splice(0)) {
        if ("done" in waiting) waiting.done();
      }
    };
  }, [scopeEpoch, scopeKey, takeOffShown]);

  useLayoutEffect(() => {
    return gate.onRelease?.(() => {
      stepsAtReleaseRef.current = stepsMadeRef.current;
    });
  }, [gate]);

  const beginStep = useCallback((step: StepBeingSaved) => {
    beingSavedRef.current.push(step);
    return () => {
      beingSavedRef.current = beingSavedRef.current.filter((other) => other !== step);
    };
  }, []);

  const showAsUndone = useCallback((step: StepBeingSaved, undone: boolean) => {
    if (undone) shownUndoneRef.current.add(step);
    else shownUndoneRef.current.delete(step);
    step.showUndone(undone);
  }, []);

  /**
   * An Undo pressed while a change is still being saved. It runs right after
   * that save, ahead of whatever is drawn after the press, and the page shows
   * it at once.
   */
  /** The saved step that a press in line will come to, past the changes still being saved. */
  const savedStepInLine = useCallback((place: UndoInLine): StepBeingSaved | null => {
    if (linesRef.current.size > 1 || waitingRef.current.length > 0) return null;
    const groups = beingSavedRef.current.map((step) => step.groupId ?? step);
    const pressed = place.directions.reduce((count, direction) => count + (direction === "undo" ? 1 : -1), 0);
    const depth = pressed - new Set(groups).size;
    const entry = historyRef.current.past.at(-depth);
    const showUndone = depth > 0 && entry ? shownUndone?.(entry.command) : null;
    return showUndone ? { groupId: null, showUndone } : null;
  }, [shownUndone]);

  const waitInLine = useCallback(
    (direction: "undo" | "redo") => {
      if (direction === "undo") beforeWait?.();
      let place = inLineRef.current;
      if (place && (place.scopeEpoch !== scopeEpoch || place.asked !== gate.asked())) place = null;
      if (!place) {
        // A new step leaves nothing to redo, so a redo only counts after an undo.
        if (direction === "redo") return;
        const turn = gate.takeTurn();
        const mine: UndoInLine = { directions: [], shown: [], scopeEpoch, asked: gate.asked(), after: [] };
        void (async () => {
          await turn;
          linesRef.current.delete(mine);
          if (inLineRef.current === mine) inLineRef.current = null;
          for (const step of mine.shown.flat().reverse()) showAsUndone(step, false);
          // The save ahead of it failed or changed nothing: never undo an older
          // step than the one the person meant.
          if (
            !mountedRef.current ||
            renderedScopeEpochRef.current !== scopeEpoch ||
            (turn && stepsMadeRef.current === stepsAtReleaseRef.current)
          ) {
            gate.release();
            for (const commitAfter of mine.after) commitAfter();
            return;
          }
          // The first one starts now, and the others wait for it.
          mine.directions.forEach((next, index) =>
            void replayRef.current(next, index === 0 ? "holds the gate" : "first"));
          for (const commitAfter of mine.after) {
            if (busyRef.current) waitingRef.current.push({ commit: commitAfter });
            else commitAfter();
          }
        })();
        linesRef.current.add(mine);
        inLineRef.current = mine;
        place = mine;
      }
      place.directions.push(direction);
      if (direction === "redo") {
        for (const step of place.shown.pop() ?? []) showAsUndone(step, false);
        return;
      }
      const left = beingSavedRef.current.filter((step) => !shownUndoneRef.current.has(step));
      const newest = left.at(-1);
      const steps = left.filter((step) => step === newest || (newest?.groupId && step.groupId === newest.groupId));
      const saved = newest ? null : savedStepInLine(place);
      if (saved) steps.push(saved);
      for (const step of [...steps].reverse()) showAsUndone(step, true);
      place.shown.push(steps);
    },
    [beforeWait, gate, savedStepInLine, scopeEpoch, showAsUndone],
  );

  const commit = useCallback(
    (
      command: AnnotationHistoryCommand<TPayload>,
      options?: {
        /** Steps that do not use the annotation mutation gate (node edits). */
        ignoreMutationGate?: boolean;
        /** Made at once, with no turn in the line of saves (a Node, a mark not sent yet). */
        apart?: boolean;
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
      // An Undo pressed before this still waits for a save. It is for what was
      // there then, so this step gets in behind it.
      const line = options?.apart ? [...linesRef.current].at(-1) : undefined;
      if (line) {
        line.after.push(() => commitRef.current(command, { ...options, ignoreMutationGate: true, apart: false }));
        if (inLineRef.current === line) inLineRef.current = null;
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
      stepsMadeRef.current += 1;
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
        return;
      }
      replaceHistory(pushConfirmedHistory(current, command), scopeEpoch);
    },
    [
      gate,
      replaceHistory,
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
    async (direction: "undo" | "redo", place?: "first" | "holds the gate") => {
      if (scopeKey === null) return;
      const holdsGate = place === "holds the gate";
      if (busyRef.current && (place || !gate.hasWaiting())) {
        // A press while the one before it is still saving is never lost.
        // Its step shows at once, where it can: on a slow connection five
        // presses took as long as five saves to be seen.
        const step = stepInLine(direction);
        const shown = step && showRef.current?.(direction, step, false) ? step : null;
        await new Promise<void>((done) => {
          waitingRef.current.push({ direction, done, shown });
        });
        return;
      }
      if (!holdsGate && (gate.isBusy() || (gate.hasWaiting() && !place))) {
        waitInLine(direction);
        return;
      }
      if (snapshot.scopeEpoch !== scopeEpoch) historyRef.current = emptyAnnotationHistory();
      const popped = popHistory(historyRef.current, direction);
      if (!popped || popped.entry.command.walkthroughId !== scopeKey) {
        if (holdsGate) gate.release();
        return;
      }
      if (!holdsGate && !gate.tryAcquire()) return;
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
        stepsMadeRef.current += 1;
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
          void replayRef.current(waiting.direction, "first").then(waiting.done);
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
      waitInLine,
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
    beginStep,
    reconcile,
    undo: useCallback(() => replay("undo"), [replay]),
    redo: useCallback(() => replay("redo"), [replay]),
    canUndo: scopeKey !== null && visible.history.past.length > 0,
    canRedo: scopeKey !== null && visible.history.future.length > 0,
    busy: visible.busy,
  };
}
