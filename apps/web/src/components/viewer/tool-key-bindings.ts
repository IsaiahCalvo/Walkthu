import { useSyncExternalStore } from "react";
import type { ToolId } from "./viewer-toolbar";

// Tool keys the person picked, as in Survey's shortcut remapping: any
// toolbar tool can take a letter or digit in the keyboard shortcuts list.
// Saved on this device. Survey forwards every remapped key event; Walkthru
// changes only tool keys, read straight by the key handler, so nothing else
// can be caught by a remap.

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

/** tool -> key, or "" for a default key the person removed. */
type Overrides = Partial<Record<ToolId, string>>;

let overrides: Overrides | null = null;

function isToolKey(key: string): boolean {
  return /^[a-z0-9]$/.test(key);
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

function defaultKeyFor(tool: ToolId): string | null {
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
  return key ? `${label}  ${key.toUpperCase()}` : label;
}

export function isDefaultToolKey(tool: ToolId): boolean {
  return toolKeyFor(tool) === defaultKeyFor(tool);
}

/**
 * Gives `tool` the pressed key. Returns null when saved, else a short reason
 * to show. A key another tool uses is refused, so one key never means two
 * tools.
 */
export function assignToolKey(
  tool: ToolId,
  pressed: string,
  toolLabel: (tool: ToolId) => string = (id) => id,
): string | null {
  const key = pressed.toLowerCase();
  if (!isToolKey(key)) return "Press a letter or a number.";
  const owner = toolKeyTable()[key];
  if (owner === tool) return null;
  if (owner) return `${key.toUpperCase()} is already ${toolLabel(owner)}.`;
  const next = { ...loadOverrides() };
  if (key === defaultKeyFor(tool)) delete next[tool];
  else next[tool] = key;
  saveOverrides(next);
  return null;
}

/** Puts a tool's default key back, unless another tool now has it. */
export function resetToolKey(
  tool: ToolId,
  toolLabel: (tool: ToolId) => string = (id) => id,
): string | null {
  const key = defaultKeyFor(tool);
  if (key) {
    const owner = toolKeyTable()[key];
    if (owner && owner !== tool) {
      return `${key.toUpperCase()} is now ${toolLabel(owner)}. Change that first.`;
    }
  }
  const next = { ...loadOverrides() };
  delete next[tool];
  saveOverrides(next);
  return null;
}

/** Removes a tool's key. */
export function clearToolKey(tool: ToolId) {
  const next = { ...loadOverrides() };
  if (defaultKeyFor(tool)) next[tool] = "";
  else delete next[tool];
  saveOverrides(next);
}

/** For tests: forget what was read from storage. */
export function resetToolKeysForTest() {
  overrides = null;
}
