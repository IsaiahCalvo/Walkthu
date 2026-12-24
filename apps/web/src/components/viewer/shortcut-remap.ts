import { useSyncExternalStore } from "react";

// Survey's custom keyboard shortcuts (its utils/customKeyboardShortcuts.js):
// a chord the person picked is turned back into the app's own chord before
// any key handler sees it, so every handler keeps reading its own keys. Tool
// letters live in tool-key-bindings.ts; every other changeable key is here.
//
// A chord is lowercase words joined by "+", in one order: mod, alt, shift,
// then the key ("mod+shift+z"). "mod" is ⌘ on Apple devices, Ctrl elsewhere.

const STORAGE_KEY = "walkthrough.shortcuts";
export const SHORTCUTS_EVENT = "walkthrough:shortcuts";

/** More of the Select and Eraser keys. Their handlers read the chord itself (tool-key-bindings.ts). */
export const LASSO_CHORD = "alt+v";
export const TEXT_SELECT_CHORD = "shift+v";
export const PARTIAL_ERASE_CHORD = "shift+e";
/** Page comment (comments/page-pins.tsx). Survey answers to it too. */
export const PAGE_COMMENT_CHORD = "shift+n";
export const VARIANT_CHORDS = [LASSO_CHORD, TEXT_SELECT_CHORD, PARTIAL_ERASE_CHORD] as const;

/** Keys held through a drag. The person's own key is held instead (shortcut-listener.ts). */
export const DRAG_CHORDS: readonly string[] = ["mod+shift+drag", "mod+drag", "alt+drag"];

/** Keys the app owns: they keep their job (Survey's list, with Scroll and F3). */
export function canChangeShortcut(chord: string): boolean {
  return DRAG_CHORDS.includes(chord) || !/(click|drag|scroll|arrow|←|→|↑|↓|space|esc|enter|delete|backspace|page up|page down|f3|\?)/.test(chord);
}

const ORDER = ["mod", "alt", "shift"];
/** The chord for a row's keycaps: ["Shift", "Mod", "G"] is "mod+shift+g". */
export function chordOf(keys: readonly string[]): string {
  const parts = keys.map((key) => (key === "+" ? "=" : key.toLowerCase()));
  return [...ORDER.filter((mod) => parts.includes(mod)), ...parts.filter((part) => !ORDER.includes(part))].join("+");
}

/** The keycaps for a chord, in Survey's order: the modifiers, then the key. */
export function chordKeycaps(chord: string): string[] {
  return chord.split("+").map((part) =>
    part === "=" ? "+" : part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1),
  );
}

export const KEY_CODES: Readonly<Record<string, string>> = {
  BracketLeft: "[",
  BracketRight: "]",
  Slash: "/",
  Period: ".",
  Minus: "-",
  Equal: "=",
};

type ChordEvent = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** Presses only a tool may answer, with the chord that was pressed (shortcut-listener.ts). */
export const toolPresses = new WeakMap<object, string>();

/** The chord a key press makes, or null for a modifier on its own. */
export function eventChord(event: ChordEvent): string | null {
  const toolPress = toolPresses.get(event);
  if (toolPress) return toolPress;
  let key = String(event.key || "").toLowerCase();
  if (!key || ["control", "meta", "alt", "shift"].includes(key)) return null;
  // Alt and Shift change what a key types, so its place on the keyboard says
  // which one it was.
  if ((event.altKey && !/^[a-z0-9]$/.test(key)) || (event.shiftKey && !/^[a-z]$/.test(key))) {
    const code = event.code || "";
    key = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : /^Digit\d$/.test(code) ? code.slice(5) : KEY_CODES[code] ?? key;
  }
  if (key === "dead" || key === "unidentified") return null;
  return [event.metaKey || event.ctrlKey ? "mod" : "", event.altKey ? "alt" : "", event.shiftKey ? "shift" : "", key === "+" ? "=" : key]
    .filter(Boolean)
    .join("+");
}

/** Why a pressed chord can't be anyone's key, in Survey's words, or null. */
export function chordProblem(chord: string | null): string | null {
  if (!chord || !/^(?:(?:mod|alt|shift)\+)*[a-z0-9[\]=/.-]$/.test(chord)) return "Press a letter or a key combination.";
  return ["mod+w", "mod+q", "mod+l", "mod+t", "mod+n", "mod+r", "mod+shift+w", "mod+shift+t"].includes(chord)
    ? "This key is used by your browser."
    : null;
}

let saved: Record<string, string> | null = null;
let version = 0;

function load(): Record<string, string> {
  if (saved) return saved;
  let read: unknown = null;
  try {
    read = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    read = null;
  }
  saved = {};
  if (read && typeof read === "object" && !Array.isArray(read)) {
    for (const [chord, pick] of Object.entries(read)) {
      if (canChangeShortcut(chord) && typeof pick === "string" && !chordProblem(pick)) saved[chord] = pick;
    }
  }
  return saved;
}

/** Every change the person made, the app's chord -> theirs. */
export function changedShortcuts(): Readonly<Record<string, string>> {
  return typeof window === "undefined" ? {} : load();
}

/** The person's own chord for one of the app's, or null while it has its default. */
export function changedShortcut(chord: string): string | null {
  return changedShortcuts()[chord] ?? null;
}

/** Saves a chord, or null to go back to the default. The list checks it first. */
export function saveShortcut(chord: string, pick: string | null) {
  const next = { ...load() };
  if (pick === null || pick === chord) delete next[chord];
  else next[chord] = pick;
  saved = next;
  version += 1;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the keys still work until the page reloads.
  }
  window.dispatchEvent(new CustomEvent(SHORTCUTS_EVENT));
}

/** Rerenders when a shortcut changes. */
export function useShortcutsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener(SHORTCUTS_EVENT, listener);
      return () => window.removeEventListener(SHORTCUTS_EVENT, listener);
    },
    () => version,
    () => 0,
  );
}

/** For tests: forget what was read from storage. */
export function resetShortcutsForTest() {
  saved = null;
}
