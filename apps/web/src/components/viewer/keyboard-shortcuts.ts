import { toolKeyFor } from "./tool-key-bindings";
import { VIEWER_TOOLS, type ToolId } from "./viewer-toolbar";

/** Window event that opens the keyboard shortcuts sheet. */
export const OPEN_KEYBOARD_SHORTCUTS_EVENT = "walkthrough:open-keyboard-shortcuts";

export type ShortcutRow = {
  /** Keys pressed together; "Mod" is ⌘ on Apple devices and Ctrl elsewhere. */
  keys: string[];
  /** Another way to do the same, shown after "or". */
  orKeys?: string[];
  label: string;
  /** A tool row: its key can be changed in the list. */
  tool?: ToolId;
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

export function toolLabel(tool: ToolId): string {
  return VIEWER_TOOLS.find((entry) => entry.id === tool)?.label ?? tool;
}

function selectKindRows(): ShortcutRow[] {
  const key = toolKeyFor("select");
  if (!key) return [];
  return [
    { keys: ["Alt", key.toUpperCase()], label: "Lasso select" },
    { keys: ["Shift", key.toUpperCase()], label: "Select text" },
  ];
}

/**
 * The rows the sheet lists. Tool keys come from the same table the key
 * handler reads, so the sheet cannot drift from what the keys do. Every
 * toolbar tool is listed, keyed first, so any of them can be given a key.
 */
export function keyboardShortcutSections({
  fitKeys = false,
}: {
  /** Nightly "suite-match": Survey's ⌘/Ctrl+0, 1, 2 fit keys (fit-shortcut-keys.ts). */
  fitKeys?: boolean;
} = {}): ShortcutSection[] {
  const toolRows: ShortcutRow[] = VIEWER_TOOLS.map((tool) => {
    const key = toolKeyFor(tool.id);
    return {
      keys: key ? [key.toUpperCase()] : [],
      label: tool.label,
      tool: tool.id,
    };
  }).sort((a, b) => Number(b.keys.length > 0) - Number(a.keys.length > 0));
  return [
    {
      title: "Tools",
      rows: [
        ...toolRows,
        // Survey's Select kinds: the Select key with Alt or Shift.
        ...selectKindRows(),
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
        { keys: ["Mod", "V"], label: "Paste at the pointer" },
        { keys: ["Mod", "D"], label: "Duplicate" },
        { keys: ["Mod", "Drag"], label: "Drag a copy" },
        { keys: ["Delete"], orKeys: ["Backspace"], label: "Delete what is picked" },
        { keys: ["Arrow keys"], label: "Nudge" },
        { keys: ["Shift", "Arrow keys"], label: "Nudge 10×" },
        { keys: ["Mod", "←"], orKeys: ["Mod", "→"], label: "Turn 1° left or right" },
        { keys: ["Shift", "Mod", "←"], orKeys: ["Shift", "Mod", "→"], label: "Turn 5° left or right" },
        { keys: ["Mod", "↑"], label: "Make 10% bigger" },
        { keys: ["Mod", "↓"], label: "Make 10% smaller" },
        { keys: ["Mod", "]"], label: "Bring forward" },
        { keys: ["Shift", "Mod", "]"], label: "Bring to front" },
        { keys: ["Mod", "["], label: "Send backward" },
        { keys: ["Shift", "Mod", "["], label: "Send to back" },
        { keys: ["Esc"], label: "Stop drawing or drop the pick" },
      ],
    },
    {
      title: "Selecting",
      rows: [
        { keys: ["Shift", "Click"], label: "Add to the pick" },
        { keys: ["Alt", "Click"], label: "Take out of the pick" },
        { keys: ["Alt", "Drag"], label: "Move or resize without snapping" },
        { keys: ["Shift", "S"], label: "Turn snapping on or off" },
      ],
    },
    {
      title: "View",
      rows: [
        { keys: ["Mod", "Scroll"], label: "Zoom" },
        ...(fitKeys
          ? [
              { keys: ["Mod", "="], label: "Zoom in" },
              { keys: ["Mod", "-"], label: "Zoom out" },
              { keys: ["Mod", "0"], label: "Fit page" },
              { keys: ["Mod", "1"], label: "Fit width" },
              { keys: ["Mod", "2"], label: "Fit height" },
            ]
          : []),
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
