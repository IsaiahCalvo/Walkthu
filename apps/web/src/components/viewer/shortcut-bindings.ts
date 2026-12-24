import { isAppleKeyboard, keyboardShortcutSections, type ShortcutChord } from "./keyboard-shortcuts";
import { TOOL_KEYS_EVENT } from "./tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

// A person's own keys for everything but the tools (whose one-letter keys live
// in tool-key-bindings.ts), as Survey's utils/customKeyboardShortcuts.js: the
// handlers all over the app keep listening for the default keys, and a press
// of the person's own key is handed on as the default one. Kept on this device.

const STORAGE_KEY = "walkthrough.shortcutKeys";

/** Mouse moves and named keys (Enter, arrows, F3…) stay as they are, as in Survey. */
export function canAssignShortcut(chord: string): boolean {
  return !/(click|wheel|drag|arrows|left|right|up$|down$|f3|space|escape|enter|delete|backspace|pageup|pagedown|home|end|\?|1-9|^0$)/.test(chord);
}

type Known = ShortcutChord & { label: string; tool: boolean };

/** Every shortcut there is, with the keys it has out of the box. */
function known(): Known[] {
  return keyboardShortcutSections().flatMap((section) =>
    section.rows.flatMap((row) => row.chords.map((each) => ({ ...each, label: row.label, tool: Boolean(row.tool) }))));
}

let saved: Record<string, string> | null = null;

function load(): Record<string, string> {
  if (saved) return saved;
  let read: unknown = null;
  try {
    read = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    // Blocked or broken storage: the default keys.
  }
  saved = read && typeof read === "object" && !Array.isArray(read)
    ? Object.fromEntries(Object.entries(read).filter((entry): entry is [string, string] => typeof entry[1] === "string" && CHORD.test(entry[1])))
    : {};
  return saved;
}

function save(next: Record<string, string>) {
  saved = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the keys still work until the page reloads.
  }
  window.dispatchEvent(new CustomEvent(TOOL_KEYS_EVENT));
}

/** The keys a shortcut answers to now. */
export function shortcutBinding({ id, chord }: ShortcutChord): string {
  return load()[id] ?? chord;
}

const CHORD = /^(?:(?:mod|alt|shift)\+)*[a-z0-9[\]=/.-]$/;

const CODE_KEYS: Readonly<Record<string, string>> = {
  BracketLeft: "[", BracketRight: "]", Slash: "/", Period: ".", Minus: "-", Equal: "=",
};

/** The key's own letter: Alt types another one on a Mac, and Shift turns ] into }. */
function baseKey(event: Pick<KeyboardEvent, "key" | "code" | "altKey" | "shiftKey">): string {
  const key = String(event.key || "").toLowerCase();
  const code = event.code || "";
  if (/^[a-z]$/.test(key)) return key;
  if (event.altKey || event.shiftKey) {
    const letter = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
    if (letter) return (letter[1] ?? letter[2]).toLowerCase();
    if (code in CODE_KEYS) return CODE_KEYS[code];
  }
  return key === "+" ? "=" : key;
}

/** The chord a press makes, or null for a modifier on its own. */
export function eventChord(event: Pick<KeyboardEvent, "key" | "code" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey">): string | null {
  const key = baseKey(event);
  if (!key || ["control", "meta", "alt", "altgraph", "shift", "dead", "unidentified"].includes(key)) return null;
  return [event.metaKey || event.ctrlKey ? "mod" : "", event.altKey ? "alt" : "", event.shiftKey ? "shift" : "", key]
    .filter(Boolean)
    .join("+");
}

/** Keys the browser keeps for itself. */
const BROWSER_KEYS = ["mod+w", "mod+q", "mod+l", "mod+t", "mod+n", "mod+r", "mod+shift+w", "mod+shift+t", "mod+shift+n"];

/** The name of the shortcut that has this key now, or null. */
export function shortcutUsing(chord: string, exceptId?: string): string | null {
  if (/^[0-9]$/.test(chord) && !known().some((each) => each.tool && each.chord === chord)) return "Pick a pinned tool";
  return known().find((each) => each.id !== exceptId && shortcutBinding(each) === chord)?.label ?? null;
}

export function usedBy(label: string): string {
  return `This key is already used by ${label}.`;
}

/** Gives a shortcut the pressed keys. Null when saved, else why not. */
export function assignShortcut(target: ShortcutChord, chord: string | null): string | null {
  if (!canAssignShortcut(target.chord)) return "This shortcut can’t be changed.";
  if (!chord || !CHORD.test(chord)) return "Press a letter or a key combination.";
  if (BROWSER_KEYS.includes(chord)) return "This key is used by your browser.";
  const owner = shortcutUsing(chord, target.id);
  if (owner) return usedBy(owner);
  const next = { ...load(), [target.id]: chord };
  if (chord === target.chord) delete next[target.id];
  save(next);
  return null;
}

export function resetShortcut(target: ShortcutChord): string | null {
  if (shortcutUsing(target.chord, target.id)) {
    return "The default key is used by another shortcut. Change that shortcut first.";
  }
  const next = { ...load() };
  delete next[target.id];
  save(next);
  return null;
}

const forwarded = new WeakSet<Event>();

const SHIFTED: Readonly<Record<string, string>> = { "[": "{", "]": "}", "/": "?", "=": "+", "-": "_" };

/** A press of a person's own key becomes a press of the default one. */
export function remapKeyDown(event: KeyboardEvent) {
  if (!Object.keys(load()).length || forwarded.has(event) || shouldIgnoreViewerHotkeyTarget(event.target)) return;
  const pressed = eventChord(event);
  if (!pressed) return;
  const all = known().filter((each) => !each.tool);
  const mine = load();
  const target = all.find((each) => mine[each.id] === pressed);
  if (!target) {
    // The old key of a shortcut that moved does nothing any more.
    if (all.some((each) => each.chord === pressed && mine[each.id] !== undefined && mine[each.id] !== pressed)
      && !all.some((each) => each.chord === pressed && mine[each.id] === undefined)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  const parts = target.chord.split("+");
  const key = parts.pop() ?? "";
  const shift = parts.includes("shift");
  const mod = parts.includes("mod");
  const apple = isAppleKeyboard();
  const code = /^[a-z]$/.test(key)
    ? `Key${key.toUpperCase()}`
    : /^[0-9]$/.test(key)
      ? `Digit${key}`
      : Object.keys(CODE_KEYS).find((each) => CODE_KEYS[each] === key) ?? event.code;
  const next = new KeyboardEvent(event.type, {
    key: shift ? SHIFTED[key] ?? key.toUpperCase() : key,
    code,
    shiftKey: shift,
    altKey: parts.includes("alt"),
    ctrlKey: mod && !apple,
    metaKey: mod && apple,
    repeat: event.repeat,
    bubbles: true,
    cancelable: true,
  });
  forwarded.add(next);
  (event.target ?? document.body).dispatchEvent(next);
}

let installed = false;

/**
 * Listens before every other key handler on the page, so it is put in place
 * as this module loads. Only a person's own presses are changed: the app sends
 * itself some keys (the selection bar's Duplicate), and those stay as sent.
 */
export function installShortcutRemapping() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", (event) => { if (event.isTrusted) remapKeyDown(event); }, true);
}
installShortcutRemapping();

/** For tests: forget what was read from storage. */
export function resetShortcutsForTest() {
  saved = null;
}
