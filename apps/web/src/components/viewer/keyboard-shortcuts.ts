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

/** Survey's Tools list order; a tool not named here comes after these. */
const TOOL_ORDER: readonly ToolId[] = [
  "pan", "select", "pen", "highlighter", "eraser", "shape-rect", "shape-ellipse", "shape-polygon",
  "shape-polyline", "shape-line", "shape-arrow", "text", "callout", "place-node",
];

/** The Select and Eraser keys do more with Alt or Shift, as in Survey. */
function toolRows(tool: ToolId, label: string): ShortcutRow[] {
  const key = toolKeyFor(tool)?.toUpperCase();
  const row: ShortcutRow = { keys: key ? [key] : [], label: tool === "select" ? "Rectangle Select" : label, tool };
  // Fixed, as Survey's: H alone is the Highlighter.
  if (tool === "hyperlink") return [{ keys: ["Shift", "H"], label }];
  if (!key) return [row];
  if (tool === "select") {
    return [row, { keys: ["Alt", key], label: "Lasso Select" }, { keys: ["Shift", key], label: "Text Select" }];
  }
  if (tool === "eraser") return [row, { keys: ["Shift", key], label: "Partial erase" }];
  return [row];
}

/**
 * The rows the sheet lists, in Survey's order and words. Tool keys come from
 * the same table the key handler reads, so the sheet cannot drift from what
 * the keys do. Every toolbar tool is listed, keyed first, so any of them can
 * be given a key.
 */
export function keyboardShortcutSections({
  fitKeys = false,
}: {
  /** Nightly "suite-match": Survey's ⌘/Ctrl+0, 1, 2 fit keys (fit-shortcut-keys.ts). */
  fitKeys?: boolean;
} = {}): ShortcutSection[] {
  const rank = (tool: ToolId) => {
    const at = TOOL_ORDER.indexOf(tool);
    return at === -1 ? TOOL_ORDER.length : at;
  };
  const tools = VIEWER_TOOLS.filter((tool) => !tool.id.startsWith("measure-"))
    .toSorted((a, b) => Number(!toolKeyFor(a.id)) - Number(!toolKeyFor(b.id)) || rank(a.id) - rank(b.id));
  return [
    { title: "Tools", rows: tools.flatMap((tool) => toolRows(tool.id, tool.label)) },
    {
      title: "View",
      rows: [
        ...(fitKeys
          ? [
              { keys: ["Mod", "+"], label: "Zoom in" },
              { keys: ["Mod", "-"], label: "Zoom out" },
              { keys: ["Mod", "0"], label: "Fit page" },
              { keys: ["Mod", "1"], label: "Fit width" },
              { keys: ["Mod", "2"], label: "Fit height" },
            ]
          : []),
        { keys: ["Mod", "Scroll"], label: "Zoom at the pointer" },
        { keys: ["Space"], label: "Hold to pan" },
        ...(fitKeys
          ? [
              { keys: ["Page Up"], label: "Scroll up one screen" },
              { keys: ["Page Down"], label: "Scroll down one screen" },
              { keys: ["Home"], label: "First page" },
              { keys: ["End"], label: "Last page" },
            ]
          : []),
        { keys: ["Shift", "S"], label: "Turn snapping on or off" },
      ],
    },
    {
      title: "Search",
      rows: [
        { keys: ["Mod", "G"], orKeys: ["F3"], label: "Next match" },
        { keys: ["Shift", "Mod", "G"], orKeys: ["Shift", "F3"], label: "Previous match" },
      ],
    },
    {
      title: "Edit",
      rows: [
        { keys: ["Mod", "Z"], label: "Undo" },
        { keys: ["Mod", "Shift", "Z"], orKeys: ["Mod", "Y"], label: "Redo" },
        { keys: ["Mod", "A"], label: "Select every Node and mark" },
        { keys: ["Mod", "C"], label: "Copy" },
        { keys: ["Mod", "X"], label: "Cut" },
        { keys: ["Mod", "V"], label: "Paste at the pointer" },
        { keys: ["Mod", "Shift", "V"], label: "Paste in place" },
        { keys: ["Mod", "D"], label: "Duplicate" },
        { keys: ["Mod", "Drag"], label: "Drag a copy" },
        { keys: ["Delete"], orKeys: ["Backspace"], label: "Delete" },
        { keys: ["Arrow keys"], label: "Nudge" },
        { keys: ["Shift", "Arrow keys"], label: "Nudge 10×" },
        { keys: ["Mod", "←"], orKeys: ["Mod", "→"], label: "Turn 1° left or right" },
        { keys: ["Mod", "Shift", "←"], orKeys: ["Mod", "Shift", "→"], label: "Turn 5° left or right" },
        { keys: ["Mod", "↑"], label: "Make 10% bigger" },
        { keys: ["Mod", "↓"], label: "Make 10% smaller" },
        { keys: ["Mod", "]"], label: "Bring forward" },
        { keys: ["Mod", "Shift", "]"], label: "Bring to front" },
        { keys: ["Mod", "["], label: "Send backward" },
        { keys: ["Mod", "Shift", "["], label: "Send to back" },
        { keys: ["Esc"], label: "Deselect, or put the tool down" },
      ],
    },
    {
      title: "Selecting",
      rows: [
        { keys: ["Shift", "Click"], label: "Add to the selection" },
        { keys: ["Alt", "Click"], label: "Remove from the selection" },
        { keys: ["Alt", "Drag"], label: "Move, resize or turn without snapping" },
      ],
    },
    {
      title: "Measure",
      rows: [
        { keys: ["Alt", "Shift", "L"], label: "Length" },
        { keys: ["Alt", "Shift", "P"], label: "Perimeter" },
        { keys: ["Alt", "Shift", "A"], label: "Area" },
      ],
    },
    { title: "Document", rows: [{ keys: ["Mod", "P"], label: "Print" }] },
    { title: "Help", rows: [{ keys: ["?"], orKeys: ["Mod", "/"], label: "Show or hide this list" }] },
  ];
}

/** Keycap text for one key on this device. */
export function keycapText(key: string, apple: boolean): string {
  if (key === "Mod") return apple ? "⌘" : "Ctrl";
  return key;
}

export function isAppleKeyboard(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}
