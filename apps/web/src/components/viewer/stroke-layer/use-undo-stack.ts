"use client";

import {recordViewerHistory} from "../viewer-session-history";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  emptyAnnotationHistory,
  entryForCommand,
  popHistory,
  pushConfirmedHistory,
  replaceFrontFuture,
  replaceTopPast,
  type AnnotationHistoryCommand,
  type AnnotationHistoryState,
} from "./annotation-history";
import {
  useAnnotationMutationGate,
  type AnnotationMutationGate,
} from "./use-annotation-mutation-gate";

export type HistoryReplayResult<TPayload> =
  | { ok: true; command: AnnotationHistoryCommand<TPayload> | null }
  | { ok: false };

export function useUndoStack<TPayload>({
  walkthroughId,
  ownsActiveViewer,
  apply,
  mutationGate,
  beforeReplay,
}: {
  walkthroughId: string;
  ownsActiveViewer: boolean;
  apply: (
    direction: "undo" | "redo",
    command: AnnotationHistoryCommand<TPayload>,
  ) => Promise<HistoryReplayResult<TPayload>>;
  mutationGate?: AnnotationMutationGate;
  beforeReplay?: () => void;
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
    return () => {
      mountedRef.current = false;
      historyRef.current = emptyAnnotationHistory();
      busyRef.current = false;
    };
  }, [scopeEpoch, scopeKey]);

  const commit = useCallback(
    (command: AnnotationHistoryCommand<TPayload>) => {
      if (
        scopeKey === null ||
        !mountedRef.current ||
        renderedScopeKeyRef.current !== scopeKey ||
        renderedScopeEpochRef.current !== scopeEpoch ||
        gate.isBusy() ||
        busyRef.current ||
        command.walkthroughId !== scopeKey
      ) {
        return;
      }
      if (snapshot.scopeEpoch !== scopeEpoch) {
        historyRef.current = emptyAnnotationHistory();
      }
      replaceHistory(pushConfirmedHistory(historyRef.current, command), scopeEpoch);
      recordViewerHistory(walkthroughId,command.redo,"commit");
    },
    [gate, replaceHistory, scopeEpoch, scopeKey, snapshot.scopeEpoch,walkthroughId],
  );

  const replay = useCallback(
    async (direction: "undo" | "redo") => {
      if (scopeKey === null || busyRef.current || gate.isBusy()) return;
      if (snapshot.scopeEpoch !== scopeEpoch) historyRef.current = emptyAnnotationHistory();
      const popped = popHistory(historyRef.current, direction);
      if (!popped || popped.entry.command.walkthroughId !== scopeKey) return;
      if (!gate.tryAcquire()) return;
      busyRef.current = true;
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
        recordViewerHistory(walkthroughId,popped.entry.command[direction],direction);
        replaceHistory(
          updatedEntry
            ? direction === "undo"
              ? replaceFrontFuture(current, updatedEntry)
              : replaceTopPast(current, updatedEntry)
            : current,
          replayScopeEpoch,
        );
      } else {
        replaceHistory(
          direction === "undo"
            ? replaceTopPast(current, popped.entry)
            : replaceFrontFuture(current, popped.entry),
          replayScopeEpoch,
        );
      }
      setSnapshot((current) =>
        current.scopeEpoch === replayScopeEpoch
          ? { ...current, busy: false }
          : current,
      );
    },
    [
      apply,
      beforeReplay,
      gate,
      replaceHistory,
      scopeEpoch,
      scopeKey,
      snapshot.scopeEpoch,
      walkthroughId,
    ],
  );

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
    undo: useCallback(() => replay("undo"), [replay]),
    redo: useCallback(() => replay("redo"), [replay]),
    canUndo: scopeKey !== null && visible.history.past.length > 0,
    canRedo: scopeKey !== null && visible.history.future.length > 0,
    busy: visible.busy,
  };
}
