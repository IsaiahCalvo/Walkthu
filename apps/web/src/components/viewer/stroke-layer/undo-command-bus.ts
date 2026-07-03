"use client";

// undo-command-bus.ts — a tiny window-scoped bridge so the ViewerToolbar (a
// sibling of the canvas layer in walkthrough-viewer) can request undo/redo and
// reflect availability without threading refs through the shell. Mirrors the
// existing walkthrough-events pattern already used for selection/deletion, but
// stays inside viewer/** (walkthrough-events.ts is outside this item's paths).
//
// StrokeLayer owns the stack; it listens for "request" and emits "state". The
// toolbar emits "request" on button click and listens for "state" to drive its
// disabled flags. On the server (no window) every call is an inert no-op.

const REQUEST_EVENT = "walkthrough:undo-redo-request";
const STATE_EVENT = "walkthrough:undo-redo-state";

export type UndoRedoRequest = "undo" | "redo";

export type UndoRedoAvailability = {
  canUndo: boolean;
  canRedo: boolean;
};

export function requestUndoRedo(request: UndoRedoRequest): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(REQUEST_EVENT, { detail: { request } }),
  );
}

export function onUndoRedoRequest(
  handler: (request: UndoRedoRequest) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ request: UndoRedoRequest }>).detail;
    if (detail?.request === "undo" || detail?.request === "redo") {
      handler(detail.request);
    }
  };
  window.addEventListener(REQUEST_EVENT, listener);
  return () => window.removeEventListener(REQUEST_EVENT, listener);
}

export function publishUndoRedoState(state: UndoRedoAvailability): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(STATE_EVENT, { detail: state }));
}

export function onUndoRedoState(
  handler: (state: UndoRedoAvailability) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<UndoRedoAvailability>).detail;
    if (detail && typeof detail.canUndo === "boolean") {
      handler({ canUndo: detail.canUndo, canRedo: Boolean(detail.canRedo) });
    }
  };
  window.addEventListener(STATE_EVENT, listener);
  return () => window.removeEventListener(STATE_EVENT, listener);
}
