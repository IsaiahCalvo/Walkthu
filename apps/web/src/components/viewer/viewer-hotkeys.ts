import type { ToolId } from "./viewer-toolbar";

export const VIEWER_TOOL_HOTKEYS = {
  v: "select",
  m: "pan",
  g: "shape-polygon",
  k: "shape-polyline",
  q: "callout",
  n: "place-node",
  p: "pen",
  h: "highlighter",
  e: "eraser",
  r: "shape-rect",
  o: "shape-ellipse",
  l: "shape-line",
  a: "shape-arrow",
  t: "text",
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

type UndoRedoKeyEvent = {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

export function annotationHistoryDirection(
  event: UndoRedoKeyEvent,
): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  const z = key === "z" || event.code === "KeyZ";
  const y = key === "y" || event.code === "KeyY";
  if (z) return event.shiftKey ? "redo" : "undo";
  return y ? "redo" : null;
}

export function shouldIgnoreViewerHotkeyTarget(
  target: EventTarget | null,
): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  if (isNotesInteractionTarget(target)) return true;
  if (element.isContentEditable) return true;

  const tagName = element.tagName?.toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }

  return Boolean(element.closest?.("[contenteditable='true'],[role='dialog'],[role='menu'],[role='listbox'],[data-keyboard-shortcuts-modal],.annotationLayer"));
}

/** Notes owns shortcuts on its canvas and controls as well as editable text. */
export function isNotesInteractionTarget(target: EventTarget | null): boolean {
  const element = target as Element | null;
  return Boolean(element?.closest?.("[data-notes-shortcut-scope], [data-notes-document], [data-notes-engine-host]"));
}
