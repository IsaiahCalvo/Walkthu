import {
  LASSO_CHORD,
  PAGE_COMMENT_CHORD,
  PARTIAL_ERASE_CHORD,
  TEXT_SELECT_CHORD,
  VARIANT_CHORDS,
  canChangeShortcut,
  changedShortcut,
  chordKeycaps,
  chordOf,
  chordProblem,
  saveShortcut,
} from "./shortcut-remap";
import { defaultKeyFor, resetToolKey, saveToolKey, toolKeyFor, variantChord } from "./tool-key-bindings";
import { VIEWER_TOOLS, type ToolId } from "./viewer-toolbar";

/** Window event that opens the keyboard shortcuts sheet. */
export const OPEN_KEYBOARD_SHORTCUTS_EVENT = "walkthrough:open-keyboard-shortcuts";

export type ShortcutRow = {
  /** Keys pressed together; "Mod" is ⌘ on Apple devices and Ctrl elsewhere. */
  keys: string[];
  /** Another way to do the same, shown beside the first. */
  orKeys?: string[];
  /** Still more ways. */
  moreKeys?: string[][];
  label: string;
  /** A tool row: a tool may have no key yet. */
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

/** Survey's Tools list order; a tool not named here comes after these. */
const TOOL_ORDER: readonly ToolId[] = [
  "pan", "select", "pen", "highlighter", "eraser", "shape-rect", "shape-ellipse", "shape-polygon",
  "shape-polyline", "shape-line", "shape-arrow", "counter", "text", "callout", "place-node",
];

/** The Select and Eraser keys do more with Alt or Shift, as in Survey. */
function toolRows(tool: ToolId, label: string): ShortcutRow[] {
  const key = defaultKeyFor(tool)?.toUpperCase();
  const row: ShortcutRow = { keys: key ? [key] : [], label: tool === "select" ? "Rectangle Select" : label, tool };
  // Fixed, as Survey's: H alone is the Highlighter.
  if (tool === "hyperlink") return [{ keys: ["Shift", "H"], label }];
  if (tool === "select") {
    return [
      row,
      { keys: chordKeycaps(LASSO_CHORD), label: "Lasso Select" },
      { keys: chordKeycaps(TEXT_SELECT_CHORD), label: "Text Select" },
    ];
  }
  if (tool === "eraser") return [row, { keys: chordKeycaps(PARTIAL_ERASE_CHORD), label: "Partial Eraser" }];
  return [row];
}

/**
 * The rows the sheet lists, in Survey's order and words, with the keys the app
 * starts with; shortcutKeys below says what a row answers to now. Tool keys
 * come from the same table the key handler reads. Every toolbar tool is listed, keyed first, so any of them can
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
    .toSorted((a, b) => Number(!defaultKeyFor(a.id)) - Number(!defaultKeyFor(b.id)) || rank(a.id) - rank(b.id));
  return [
    { title: "Tools", rows: [
      ...tools.flatMap((tool) => toolRows(tool.id, tool.label)),
      { keys: chordKeycaps(PAGE_COMMENT_CHORD), label: "Page comment" },
      { keys: ["1 to 9"], label: "Pick a pinned tool (0 picks the last)" },
      { keys: ["Mod", "K"], label: "Pin a tool" },
    ] },
    {
      title: "View",
      rows: [
        ...(fitKeys
          ? [
              { keys: ["Mod", "+"], label: "Zoom in" },
              { keys: ["Mod", "-"], label: "Zoom out" },
              { keys: ["Mod", "0"], label: "Fit page" },
              { keys: ["Mod", "1"], label: "Fit width" },
              { keys: ["Mod", "Shift", "F"], label: "Full screen" },
              { keys: ["Mod", "2"], label: "Fit height" },
              { keys: ["Mod", "M"], label: "Keep this zoom (stop fitting)" },
              { keys: ["Mod", "Shift", "Drag"], label: "Zoom to an area" },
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
              { keys: ["←"], orKeys: ["→"], moreKeys: [["Shift", "↑"], ["Shift", "↓"]], label: "Previous or next page, with nothing selected" },
            ]
          : []),
        { keys: ["Shift", "S"], label: "Turn snapping on or off" },
      ],
    },
    {
      title: "Search",
      rows: [
        { keys: ["Mod", "F"], label: "Search text" },
        { keys: ["Enter"], orKeys: ["Mod", "G"], moreKeys: [["F3"]], label: "Next match" },
        { keys: ["Shift", "Enter"], orKeys: ["Mod", "Shift", "G"], moreKeys: [["Shift", "F3"]], label: "Previous match" },
      ],
    },
    {
      title: "Edit",
      rows: [
        { keys: ["Mod", "Z"], label: "Undo" },
        { keys: ["Mod", "Shift", "Z"], orKeys: ["Mod", "Y"], label: "Redo" },
        { keys: ["Mod", "C"], label: "Copy" },
        { keys: ["Mod", "X"], label: "Cut" },
        { keys: ["Mod", "V"], label: "Paste at the pointer" },
        { keys: ["Mod", "Shift", "V"], label: "Paste in place" },
        { keys: ["Mod", "A"], label: "Select all on page" },
        { keys: ["Mod", "D"], label: "Duplicate" },
        { keys: ["Mod", "Drag"], label: "Drag a copy" },
        { keys: ["Delete"], orKeys: ["Backspace"], label: "Delete" },
        { keys: ["Arrow keys"], label: "Nudge" },
        { keys: ["Shift", "Arrow keys"], label: "Nudge 10×" },
        { keys: ["Mod", "←"], orKeys: ["Mod", "→"], label: "Turn 1°" },
        { keys: ["Mod", "Shift", "←"], orKeys: ["Mod", "Shift", "→"], label: "Turn 5°" },
        { keys: ["Mod", "↑"], orKeys: ["Mod", "↓"], label: "Bigger or smaller" },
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
        { keys: ["Space"], label: "While dragging: switch Window / Crossing" },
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
    {
      title: "Polygon & Polyline",
      rows: [
        { keys: ["Click"], label: "Place the next point" },
        { keys: ["Shift", "Click"], label: "Lock the next segment to 15°, 45° or 90° (set in Settings)" },
        { keys: ["Backspace"], label: "Take back the last point" },
        { keys: ["Enter"], label: "Finish the shape" },
        { keys: ["Esc"], label: "Discard the unfinished shape" },
      ],
    },
    // While the Pages panel is the last thing clicked.
    { title: "Pages panel", rows: [{ keys: ["Mod", "A"], label: "Select every page" }] },
    {
      title: "Document",
      rows: [
        { keys: ["Mod", "S"], label: "Save" },
        { keys: ["Mod", "P"], label: "Print" },
        { keys: ["Mod", "Shift", "P"], label: "Print a flattened copy" },
        { keys: ["Alt", "Shift", "]"], label: "Next open document" },
        { keys: ["Alt", "Shift", "["], label: "Previous open document" },
      ],
    },
    { title: "Help", rows: [{ keys: ["?"], orKeys: ["Mod", "/"], label: "Show or hide this list" }] },
  ];
}

/** One key box in the list: the app's own chord, or a tool that may have none. */
export type ShortcutSlot = { chord: string; tool?: ToolId };

/** Every way a row can be pressed. */
export const rowKeys = ({ keys, orKeys, moreKeys = [] }: ShortcutRow) => [keys, ...(orKeys ? [orKeys] : []), ...moreKeys];

/** The key boxes a row shows. */
export function shortcutSlots(row: ShortcutRow): ShortcutSlot[] {
  if (row.tool) return [{ chord: chordOf(row.keys), tool: row.tool }];
  return rowKeys(row).map((keys) => ({ chord: chordOf(keys) }));
}

export function slotCanChange(slot: ShortcutSlot): boolean {
  return Boolean(slot.tool) || canChangeShortcut(slot.chord);
}

/** The chord a box answers to now, or "" for a tool with no key. */
export function slotChord({ chord, tool }: ShortcutSlot): string {
  if (tool) return toolKeyFor(tool) ?? "";
  if ((VARIANT_CHORDS as readonly string[]).includes(chord)) return variantChord(chord);
  return changedShortcut(chord) ?? chord;
}

/** True once the person changed this box. */
export function slotChanged(slot: ShortcutSlot): boolean {
  if (slot.tool) return (toolKeyFor(slot.tool) ?? "") !== (defaultKeyFor(slot.tool) ?? "");
  return changedShortcut(slot.chord) !== null;
}

function allSlots(): ShortcutSlot[] {
  return keyboardShortcutSections({ fitKeys: true }).flatMap((section) => section.rows.flatMap(shortcutSlots));
}

const sameSlot = (a: ShortcutSlot, b: ShortcutSlot) => (a.tool ? a.tool === b.tool : !b.tool && a.chord === b.chord);

/** What the list calls a slot, for "already used by Pen". */
function slotLabel(slot: ShortcutSlot): string {
  const rows = keyboardShortcutSections({ fitKeys: true }).flatMap((section) => section.rows);
  return rows.find((row) => shortcutSlots(row).some((one) => sameSlot(one, slot)))?.label ?? "another shortcut";
}

/** The slot, other than this one, that answers to a chord now. */
function slotFor(chord: string, but: ShortcutSlot): ShortcutSlot | undefined {
  return allSlots().find((slot) => !sameSlot(slot, but) && slotChord(slot) === chord);
}

/** Gives a box the pressed chord. Null when saved, else why not, in Survey's words. */
export function assignShortcut(slot: ShortcutSlot, pressed: string | null): string | null {
  const problem = chordProblem(pressed);
  if (problem) return problem;
  const chord = pressed!;
  if (chord === slotChord(slot)) return null;
  // Select's and Eraser's Alt and Shift keys move with the tool's own key.
  const moved = slot.tool === "select" ? ["alt", "shift"] : slot.tool === "eraser" ? ["shift"] : [];
  const taken = [chord, ...(chord.length === 1 ? moved.map((mod) => `${mod}+${chord}`) : [])]
    .map((one) => slotFor(one, slot))
    .find(Boolean);
  if (taken) return `This key is already used by ${slotLabel(taken)}.`;
  if (slot.tool) saveToolKey(slot.tool, chord);
  else saveShortcut(slot.chord, chord);
  return null;
}

/** Puts a box's own key back. Null when done, else why not. */
export function resetShortcut(slot: ShortcutSlot): string | null {
  if (slot.chord && slotFor(slot.chord, slot)) {
    return "The default key is used by another shortcut. Change that shortcut first.";
  }
  if (slot.tool) resetToolKey(slot.tool);
  else saveShortcut(slot.chord, null);
  return null;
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
