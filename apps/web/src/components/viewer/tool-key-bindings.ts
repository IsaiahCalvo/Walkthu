import { useSyncExternalStore } from "react";
import {
  LASSO_CHORD,
  PARTIAL_ERASE_CHORD,
  TEXT_SELECT_CHORD,
  changedShortcut,
  chordProblem,
  eventChord,
} from "./shortcut-remap";
import type { ToolId } from "./viewer-toolbar";

// Tool keys the person picked, as in Survey's shortcut remapping: any
// toolbar tool can take a key or a key combination in the keyboard shortcuts
// list. Saved on this device and read straight by the key handler. Every
// other key the person can change is in shortcut-remap.ts.

/** Tool keys out of the box. */
export const DEFAULT_TOOL_KEYS = {
  m: "pan",
  v: "select",
  n: "place-node",
  p: "pen",
  h: "highlighter",
  e: "eraser",
  r: "shape-rect",
  o: "shape-ellipse",
  g: "shape-polygon",
  k: "shape-polyline",
  l: "shape-line",
  a: "shape-arrow",
  c: "counter",
  t: "text",
  q: "callout",
} as const satisfies Record<string, ToolId>;

const STORAGE_KEY = "walkthrough.toolKeys";
export const TOOL_KEYS_EVENT = "walkthrough:tool-keys";

/** tool -> key ("p") or chord ("mod+k"), or "" for a default key the person removed. */
type Overrides = Partial<Record<ToolId, string>>;

let overrides: Overrides | null = null;

function isToolKey(key: string): boolean {
  return !chordProblem(key);
}

function loadOverrides(): Overrides {
  if (overrides) return overrides;
  let saved: unknown = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    saved = null;
  }
  const next: Overrides = {};
  if (saved && typeof saved === "object" && !Array.isArray(saved)) {
    for (const [tool, key] of Object.entries(saved)) {
      if (typeof key === "string" && (key === "" || isToolKey(key))) {
        next[tool as ToolId] = key;
      }
    }
  }
  overrides = next;
  return next;
}

function saveOverrides(next: Overrides) {
  overrides = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the keys still work until the page reloads.
  }
  window.dispatchEvent(new CustomEvent(TOOL_KEYS_EVENT));
}

export function defaultKeyFor(tool: ToolId): string | null {
  for (const [key, defaultTool] of Object.entries(DEFAULT_TOOL_KEYS)) {
    if (defaultTool === tool) return key;
  }
  return null;
}

/** The key -> tool table in effect on this device. */
export function toolKeyTable(): Record<string, ToolId> {
  const saved = typeof window === "undefined" ? {} : loadOverrides();
  const table: Record<string, ToolId> = {};
  for (const [key, tool] of Object.entries(DEFAULT_TOOL_KEYS)) {
    if (saved[tool] === undefined) table[key] = tool;
  }
  for (const [tool, key] of Object.entries(saved)) {
    if (key) table[key] = tool as ToolId;
  }
  return table;
}

/** The key a tool answers to now, or null. */
export function toolKeyFor(tool: ToolId): string | null {
  for (const [key, keyTool] of Object.entries(toolKeyTable())) {
    if (keyTool === tool) return key;
  }
  return null;
}

/** The tool a pressed key or combination picks, or null. */
export function toolForKeyEvent(event: KeyboardEvent): ToolId | null {
  const chord = eventChord(event);
  return chord ? toolKeyTable()[chord] ?? null : null;
}

/**
 * The Select and Eraser keys do more with Alt or Shift (Lasso Select, Text
 * Select, Partial erase). Those follow the tool's own key until they are
 * changed too.
 */
export function variantChord(chord: string): string {
  const changed = changedShortcut(chord);
  if (changed) return changed;
  const key = toolKeyFor(chord === PARTIAL_ERASE_CHORD ? "eraser" : "select");
  return key && key.length === 1 ? `${chord.split("+")[0]}+${key}` : chord;
}

/** Which way to select a pressed key asks for, or null. */
export function selectModeForKeyEvent(event: KeyboardEvent): "rectangle" | "lasso" | "text" | null {
  const chord = eventChord(event);
  if (!chord) return null;
  if (chord === variantChord(LASSO_CHORD)) return "lasso";
  if (chord === variantChord(TEXT_SELECT_CHORD)) return "text";
  return toolKeyTable()[chord] === "select" ? "rectangle" : null;
}

export function isPartialEraseKey(event: KeyboardEvent): boolean {
  return eventChord(event) === variantChord(PARTIAL_ERASE_CHORD);
}

/** "p" is "P"; "alt+shift+p" is "Alt+Shift+P". */
function keyWords(chord: string): string {
  return chord
    .split("+")
    .map((part) =>
      part === "mod"
        ? /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? "\u2318" : "Ctrl"
        : part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1),
    )
    .join("+");
}

/** A tool button's hint: its name, two spaces, its key now ("Pen  P"), as Survey's. */
export function useToolHint(label: string, tool: ToolId): string {
  const key = useSyncExternalStore(
    (listener) => {
      window.addEventListener(TOOL_KEYS_EVENT, listener);
      return () => window.removeEventListener(TOOL_KEYS_EVENT, listener);
    },
    () => toolKeyFor(tool),
    () => null,
  );
  return key ? `${label}  ${keyWords(key)}` : label;
}

/** Gives a tool a key or a combination. The list checks that it is free first. */
export function saveToolKey(tool: ToolId, chord: string) {
  const next = { ...loadOverrides() };
  if (chord === defaultKeyFor(tool)) delete next[tool];
  else next[tool] = chord;
  saveOverrides(next);
}

/** Puts a tool's default key back, or takes its key away when it had none. */
export function resetToolKey(tool: ToolId) {
  const next = { ...loadOverrides() };
  delete next[tool];
  saveOverrides(next);
}

/** For tests: forget what was read from storage. */
export function resetToolKeysForTest() {
  overrides = null;
}
