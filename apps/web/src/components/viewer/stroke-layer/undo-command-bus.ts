"use client";

import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";

export type UndoRedoAvailability = {
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
};

export function requestAnnotationHistory(
  walkthroughId: string,
  direction: "undo" | "redo",
): void {
  if (!walkthroughId) return;
  dispatchWalkthroughEvent("walkthrough.annotations.history.requested", {
    walkthroughId,
    direction,
  });
}

export function onAnnotationHistoryRequest(
  walkthroughId: string,
  handler: (direction: "undo" | "redo") => void,
): () => void {
  if (!walkthroughId) return () => {};
  return addWalkthroughEventListener(
    "walkthrough.annotations.history.requested",
    ({ detail }) => {
      if (detail.walkthroughId === walkthroughId) handler(detail.direction);
    },
  );
}

const latestHistoryState = new Map<string, UndoRedoAvailability>();

export function publishAnnotationHistoryState(
  walkthroughId: string,
  state: UndoRedoAvailability,
): void {
  if (!walkthroughId) return;
  const snapshot: UndoRedoAvailability = {
    canUndo: state.canUndo,
    canRedo: state.canRedo,
    busy: state.busy,
  };
  latestHistoryState.set(walkthroughId, snapshot);
  dispatchWalkthroughEvent("walkthrough.annotations.history.state.changed", {
    walkthroughId,
    ...snapshot,
  });
}

export function onAnnotationHistoryState(
  walkthroughId: string,
  handler: (state: UndoRedoAvailability) => void,
): () => void {
  if (!walkthroughId) return () => {};
  const current = latestHistoryState.get(walkthroughId);
  if (current) handler({ ...current });
  return addWalkthroughEventListener(
    "walkthrough.annotations.history.state.changed",
    ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      handler({
        canUndo: detail.canUndo,
        canRedo: detail.canRedo,
        busy: detail.busy,
      });
    },
  );
}
