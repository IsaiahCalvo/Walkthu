import type { ToolId } from "./viewer-toolbar";

export const VIEWER_TOOL_HOTKEYS = {
  v: "select",
  n: "place-node",
  p: "pen",
  h: "highlighter",
  e: "eraser",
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
