// Walkthru's types for Survey's undoWindow.js (copied byte for byte; see README.md).
export function isPageLeaving(): boolean;
/** Runs `send` after `ms`, or at once when the page closes. The answer calls it off. */
export function afterUndoWindow(send: () => unknown, ms: number): () => void;
export function withLeavingKeepalive(fetchImpl: typeof fetch): typeof fetch;
