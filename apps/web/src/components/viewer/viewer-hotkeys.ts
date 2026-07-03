import type { ToolId } from "./viewer-toolbar";

export const VIEWER_TOOL_HOTKEYS = {
  v: "select",
  n: "place-node",
  p: "pen",
  h: "highlighter",
  e: "eraser",
  // Shape tools. `a` (arrow) is only consumed for a bare press — the tool
  // hotkey handler bails on ctrl/meta, so Cmd/Ctrl+A select-all is untouched.
  r: "shape-rect",
  o: "shape-ellipse",
  l: "shape-line",
  a: "shape-arrow",
} as const satisfies Record<string, ToolId>;

export function getViewerToolHotkey(key: string): ToolId | null {
  const normalizedKey = key.toLowerCase() as keyof typeof VIEWER_TOOL_HOTKEYS;
  return VIEWER_TOOL_HOTKEYS[normalizedKey] ?? null;
}

export function isSpacePanHotkey(key: string, code: string): boolean {
  return key === " " || code === "Space";
}

export function isSelectAllHotkey(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.key.toLowerCase() === "a" &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey
  );
}

// Undo/redo keyboard standard, ported verbatim from Survey's undoRedoHotkeys.js
//   UNDO = Cmd+Z or Ctrl+Z (no Shift)
//   REDO = Cmd+Shift+Z, Ctrl+Shift+Z, Cmd+Y, or Ctrl+Y — all four work.
// `event.code` (physical key) is checked alongside `event.key` because some
// layouts report a different `key` while the physical Z/Y is held with
// Ctrl+Shift — `code` is layout-stable.
type KeyEventLike = {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

function isZKey(event: KeyEventLike): boolean {
  const key = typeof event.key === "string" ? event.key.toLowerCase() : "";
  return key === "z" || event.code === "KeyZ";
}

function isYKey(event: KeyEventLike): boolean {
  const key = typeof event.key === "string" ? event.key.toLowerCase() : "";
  return key === "y" || event.code === "KeyY";
}

/** True when the event is Cmd+Z / Ctrl+Z (no Shift). */
export function isUndoKeyEvent(event: KeyEventLike): boolean {
  if (!event || !(event.metaKey || event.ctrlKey)) return false;
  if (event.altKey) return false;
  return !event.shiftKey && isZKey(event);
}

/** True when the event is Cmd+Shift+Z, Ctrl+Shift+Z, Cmd+Y, or Ctrl+Y. */
export function isRedoKeyEvent(event: KeyEventLike): boolean {
  if (!event || !(event.metaKey || event.ctrlKey)) return false;
  if (event.altKey) return false;
  if (event.shiftKey && isZKey(event)) return true;
  return isYKey(event);
}

/** True when the event belongs to the undo/redo hotkey family at all. */
export function isUndoRedoKeyEvent(event: KeyEventLike): boolean {
  return isUndoKeyEvent(event) || isRedoKeyEvent(event);
}

export function shouldIgnoreViewerHotkeyTarget(
  target: EventTarget | null,
): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  if (element.isContentEditable) return true;

  const tagName = element.tagName?.toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }

  return Boolean(element.closest?.("[contenteditable='true']"));
}
