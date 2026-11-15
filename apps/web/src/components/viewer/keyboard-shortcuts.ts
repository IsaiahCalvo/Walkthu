import { VIEWER_TOOL_HOTKEYS } from "./viewer-hotkeys";
import { VIEWER_TOOLS } from "./viewer-toolbar";

/** Window event that opens the keyboard shortcuts sheet. */
export const OPEN_KEYBOARD_SHORTCUTS_EVENT = "walkthrough:open-keyboard-shortcuts";

export type ShortcutRow = {
  /** Keys pressed together; "Mod" is ⌘ on Apple devices and Ctrl elsewhere. */
  keys: string[];
  /** Another way to do the same, shown after "or". */
  orKeys?: string[];
  label: string;
};

export type ShortcutSection = { title: string; rows: ShortcutRow[] };

/** "?" or ⌘/Ctrl + / opens and closes the sheet, as in Survey. */
export function isKeyboardShortcutsKey(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.altKey) return false;
  if (event.key === "?" && !event.ctrlKey && !event.metaKey) return true;
  return event.key === "/" && (event.ctrlKey || event.metaKey);
}

/**
 * The rows the sheet lists. Tool keys come straight from the key handler's
 * own table, so the sheet cannot drift from what the keys do.
 */
export function keyboardShortcutSections(): ShortcutSection[] {
  const toolLabel = new Map(VIEWER_TOOLS.map((tool) => [tool.id, tool.label]));
  const toolRows = Object.entries(VIEWER_TOOL_HOTKEYS).map(([key, tool]) => ({
    keys: [key.toUpperCase()],
    label: toolLabel.get(tool) ?? tool,
  }));
  return [
    {
      title: "Tools",
      rows: [
        ...toolRows,
        { keys: ["Space"], label: "Hold to pan with the pointer" },
      ],
    },
    {
      title: "Edit",
      rows: [
        { keys: ["Mod", "Z"], label: "Undo" },
        { keys: ["Shift", "Mod", "Z"], orKeys: ["Mod", "Y"], label: "Redo" },
        { keys: ["Mod", "A"], label: "Pick every node and annotation" },
        { keys: ["Mod", "C"], label: "Copy" },
        { keys: ["Mod", "X"], label: "Cut" },
        { keys: ["Mod", "V"], label: "Paste" },
        { keys: ["Mod", "D"], label: "Duplicate" },
        { keys: ["Delete"], orKeys: ["Backspace"], label: "Delete what is picked" },
        { keys: ["Esc"], label: "Stop drawing or drop the pick" },
      ],
    },
    {
      title: "View",
      rows: [
        { keys: ["Mod", "Scroll"], label: "Zoom" },
        { keys: ["Mod", "G"], orKeys: ["F3"], label: "Next search match" },
        { keys: ["Shift", "Mod", "G"], orKeys: ["Shift", "F3"], label: "Previous search match" },
        { keys: ["?"], orKeys: ["Mod", "/"], label: "Show or hide this list" },
      ],
    },
  ];
}

/** Keycap text for one key on this device. */
export function keycapText(key: string, apple: boolean): string {
  if (key === "Mod") return apple ? "⌘" : "Ctrl";
  if (key === "Shift") return apple ? "⇧" : "Shift";
  return key;
}

export function isAppleKeyboard(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}
