import { DEFAULT_TOOL_KEYS, toolKeyTable } from "./tool-key-bindings";
import { measureKindForKey } from "@/vendor/survey-viewer/src/utils/measure/measureKeys";
import { measureToolForKind } from "./stroke-layer/measure-tool";
import type { ToolId } from "./viewer-toolbar";

/** Tool keys out of the box; the person can change them (tool-key-bindings). */
export const VIEWER_TOOL_HOTKEYS = DEFAULT_TOOL_KEYS;

export function getViewerToolHotkey(key: string): ToolId | null {
  return toolKeyTable()[key.toLowerCase()] ?? null;
}

/** Survey's Alt+Shift+letter keys for the measure tools. */
export function getMeasureHotkey(event: KeyboardEvent): ToolId | null {
  const kind = measureKindForKey(event, { depth: true });
  return kind && measureToolForKind(kind);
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

function isModalNativeDialog(dialog: Element): boolean {
  try {
    return dialog.matches(":modal");
  } catch {
    // No `:modal` support: an open <dialog> is taken as modal.
    return true;
  }
}

/**
 * An open modal dialog (the delete confirm, a confirm card) owns the keys:
 * Undo and Redo must not reach the plan behind it (#1001). A <dialog> shown
 * with show(), like the dev log toast, is not modal and doesn't count.
 */
export function isModalDialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  const candidates = document.querySelectorAll<HTMLElement>(
    'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
  );
  for (const candidate of candidates) {
    if (candidate.closest("[hidden], [inert], [aria-hidden='true']")) continue;
    if (candidate.tagName === "DIALOG" && !isModalNativeDialog(candidate)) continue;
    return true;
  }
  return false;
}

export function shouldIgnoreViewerHotkeyTarget(
  target: EventTarget | null,
): boolean {
  // Behind an open dialog the page takes no keys at all: P there picked the
  // Pen, and Delete deleted the picked mark, with nothing to see it by.
  if (isModalDialogOpen()) return true;

  const element = target as HTMLElement | null;
  if (element) {
    if (element.isContentEditable) return true;

    const tagName = element.tagName?.toLowerCase();
    if (tagName === "input" || tagName === "textarea" || tagName === "select") {
      return true;
    }

    if (
      element.closest?.(
        "[contenteditable='true'], [data-testid='global-workspace-panel'][data-open='true'], [data-testid='global-workspace-sheet'], [role='menu']",
      )
    ) {
      return true;
    }
  }

  if (typeof document !== "undefined") {
    const active = document.activeElement as HTMLElement | null;
    if (active?.matches?.("textarea[data-text-draft], textarea[data-text-edit]")) {
      return true;
    }
  }

  return false;
}
