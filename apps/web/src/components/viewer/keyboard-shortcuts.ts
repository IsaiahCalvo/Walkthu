import { toolKeyFor } from "./tool-key-bindings";
import { VIEWER_TOOLS, type ToolId } from "./viewer-toolbar";

/** Window event that opens the keyboard shortcuts sheet. */
export const OPEN_KEYBOARD_SHORTCUTS_EVENT = "walkthrough:open-keyboard-shortcuts";

/**
 * What the keyboard shortcuts sheet lists, in Survey's order and words
 * (src/utils/keyboardShortcuts.js): every key the app answers to, and none
 * that does nothing.
 *
 * A chord is written as Survey's: lowercase, joined by "+", modifiers first
 * ("mod" is ⌘ on a Mac and Ctrl elsewhere, then "alt", "shift"), then the key.
 */
export type ShortcutChord = {
  /** Names the shortcut for a person's own key; stays put when the default moves. */
  id: string;
  /** The keys out of the box, which the app's handlers listen for. */
  chord: string;
};

export type ShortcutRow = {
  /** One row may answer to more than one chord, shown as "A or B". */
  chords: ShortcutChord[];
  label: string;
  /** A tool row: its key is one letter or number, and it can have none. */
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
  return tool === "select" ? "Rectangle Select" : VIEWER_TOOLS.find((entry) => entry.id === tool)?.label ?? tool;
}

/** Survey's Tools list order; a tool not named here comes after these. */
const TOOL_ORDER: readonly ToolId[] = [
  "pan", "select", "pen", "highlighter", "eraser", "shape-rect", "shape-ellipse", "shape-polygon",
  "shape-polyline", "shape-line", "shape-arrow", "text", "callout", "place-node",
];

/** The Select and Eraser keys do more with Alt or Shift, as in Survey. */
function toolRows(tool: ToolId): ShortcutRow[] {
  const key = toolKeyFor(tool);
  const row: ShortcutRow = { chords: key ? [{ id: `tool:${tool}`, chord: key }] : [], label: toolLabel(tool), tool };
  if (!key) return [row];
  const more = (id: string, modifier: string, label: string): ShortcutRow => ({
    chords: [{ id, chord: `${modifier}+${key}` }],
    label,
  });
  if (tool === "select") return [row, more("select:lasso", "alt", "Lasso Select"), more("select:text", "shift", "Text Select")];
  if (tool === "eraser") return [row, more("eraser:partial", "shift", "Partial erase")];
  return [row];
}

function row(label: string, ...chords: string[]): ShortcutRow {
  return { label, chords: chords.map((chord) => ({ id: chord, chord })) };
}

/**
 * The sheet, top to bottom. Tool keys come from the same table the key
 * handler reads, so the sheet cannot drift from what the keys do. Every
 * toolbar tool is listed, keyed first, so any of them can be given a key.
 */
export function keyboardShortcutSections({
  fitKeys = true,
  fullScreen = true,
  tabs = true,
}: {
  /** The "suite-match" flag: Survey's ⌘/Ctrl zoom and fit keys (fit-shortcut-keys.ts). */
  fitKeys?: boolean;
  /** This browser can go full screen (full-screen.ts). */
  fullScreen?: boolean;
  /** There are tabs to step through: a file with no account has none. */
  tabs?: boolean;
} = {}): ShortcutSection[] {
  const rank = (tool: ToolId) => {
    const at = TOOL_ORDER.indexOf(tool);
    return at === -1 ? TOOL_ORDER.length : at;
  };
  const tools = VIEWER_TOOLS.filter((tool) => !tool.id.startsWith("measure-"))
    .toSorted((a, b) => Number(!toolKeyFor(a.id)) - Number(!toolKeyFor(b.id)) || rank(a.id) - rank(b.id));
  return [
    {
      title: "Tools",
      rows: [
        ...tools.flatMap((tool) => toolRows(tool.id)),
        row("Pick a pinned tool, in the bar's order", "1-9", "0"),
        row("Pin a tool", "mod+k"),
      ],
    },
    {
      title: "View",
      rows: [
        ...(fitKeys ? [row("Zoom in", "mod+="), row("Zoom out", "mod+-")] : []),
        row("Zoom at the pointer", "mod+wheel"),
        ...(fitKeys ? [row("Fit page", "mod+0"), row("Fit width", "mod+1")] : []),
        ...(fullScreen ? [row("Full screen", "mod+shift+f")] : []),
        ...(fitKeys ? [row("Fit height", "mod+2")] : []),
        row("Keep this zoom (stop fitting)", "mod+m"),
        row("Zoom to an area", "mod+shift+drag"),
        row("Hold to pan", "space"),
        row("Scroll up one screen", "pageup"),
        row("Scroll down one screen", "pagedown"),
        row("First page", "home"),
        row("Last page", "end"),
        row("Previous page (with nothing picked)", "left", "shift+up"),
        row("Next page (with nothing picked)", "right", "shift+down"),
        row("Turn snapping on or off", "shift+s"),
      ],
    },
    {
      title: "Search",
      rows: [
        row("Search text", "mod+f"),
        row("Next match", "enter", "mod+g", "f3"),
        row("Previous match", "shift+enter", "mod+shift+g", "shift+f3"),
      ],
    },
    {
      title: "Edit",
      rows: [
        row("Undo", "mod+z"),
        row("Redo", "mod+shift+z", "mod+y"),
        row("Select every Node and mark", "mod+a"),
        row("Copy", "mod+c"),
        row("Cut", "mod+x"),
        row("Paste at the pointer", "mod+v"),
        row("Paste in place", "mod+shift+v"),
        row("Duplicate", "mod+d"),
        row("Drag a copy", "mod+drag"),
        row("Delete", "delete", "backspace"),
        row("Nudge", "arrows"),
        row("Nudge 10×", "shift+arrows"),
        row("Turn 1° left or right", "mod+left", "mod+right"),
        row("Turn 5° left or right", "mod+shift+left", "mod+shift+right"),
        row("Make 10% bigger", "mod+up"),
        row("Make 10% smaller", "mod+down"),
        row("Bring forward", "mod+]"),
        row("Bring to front", "mod+shift+]"),
        row("Send backward", "mod+["),
        row("Send to back", "mod+shift+["),
        row("Deselect, or put the tool down", "escape"),
      ],
    },
    {
      title: "Selecting",
      rows: [
        row("Add to the selection", "shift+click"),
        row("Remove from the selection", "alt+click"),
        row("While dragging: switch Window / Crossing", "space"),
        row("Move, resize or turn without snapping", "alt+drag"),
      ],
    },
    {
      title: "Measure",
      rows: [row("Length", "alt+shift+l"), row("Perimeter", "alt+shift+p"), row("Area", "alt+shift+a")],
    },
    {
      title: "Polygon & Polyline",
      rows: [
        row("Place the next point", "click"),
        row("Lock the next segment to 15°, 45° or 90° (set in Settings)", "shift+click"),
        row("Finish the shape", "enter"),
        row("Discard the unfinished shape", "escape"),
      ],
    },
    {
      title: "Document",
      rows: [
        row("Save", "mod+s"),
        row("Print", "mod+p"),
        ...(tabs ? [row("Next open document", "alt+shift+]"), row("Previous open document", "alt+shift+[")] : []),
      ],
    },
    { title: "Help", rows: [row("Show or hide this list", "?", "mod+/")] },
  ];
}

const NAMED_KEYS: Readonly<Record<string, string>> = {
  space: "Space",
  enter: "Enter",
  escape: "Esc",
  delete: "Delete",
  backspace: "Backspace",
  arrows: "Arrow keys",
  left: "Left",
  right: "Right",
  up: "Up",
  down: "Down",
  pageup: "Page Up",
  pagedown: "Page Down",
  home: "Home",
  end: "End",
  click: "Click",
  drag: "Drag",
  wheel: "Wheel",
  "1-9": "1 to 9",
  "=": "+",
  "-": "-",
};

/** The words on the key box for one chord: "Ctrl + Shift + F", ⌘ on a Mac. */
export function chordText(chord: string, apple: boolean): string {
  const parts = chord.split("+");
  const key = parts.pop() ?? "";
  const modifiers = parts.map((part) =>
    part === "mod" ? (apple ? "⌘" : "Ctrl") : part === "shift" ? "Shift" : part === "alt" ? "Alt" : part);
  return [...modifiers, NAMED_KEYS[key] ?? key.toUpperCase()].join(" + ");
}

export function isAppleKeyboard(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}
