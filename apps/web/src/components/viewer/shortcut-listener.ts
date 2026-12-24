import { KEY_CODES, VARIANT_CHORDS, changedShortcuts, eventChord, toolPresses } from "./shortcut-remap";
import { toolKeyTable, variantChord } from "./tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

// Hears every key first and turns a changed shortcut back into the app's own
// keys (Survey's installShortcutRemapping). Import it for its effect.

const forwarded = new WeakSet<Event>();

function forward(event: KeyboardEvent, keys: KeyboardEventInit): KeyboardEvent {
  event.preventDefault();
  event.stopImmediatePropagation();
  const next = new KeyboardEvent(event.type, { ...keys, repeat: event.repeat, bubbles: true, cancelable: true });
  forwarded.add(next);
  return next;
}

function appleKeys(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/** The key press that makes one of the app's own chords. */
function pressOf(chord: string): KeyboardEventInit {
  const parts = chord.split("+");
  const key = parts.pop()!;
  const shiftKey = parts.includes("shift");
  const mod = parts.includes("mod");
  const code = /^[a-z]$/.test(key)
    ? `Key${key.toUpperCase()}`
    : /^\d$/.test(key)
      ? `Digit${key}`
      : Object.entries(KEY_CODES).find(([, typed]) => typed === key)?.[0];
  // A named key (Home, End) is written with a capital.
  const name = key.length > 1 ? key[0]!.toUpperCase() + key.slice(1) : key;
  return {
    key: shiftKey && key.length === 1 ? key.toUpperCase() : name,
    code: code ?? name,
    shiftKey,
    altKey: parts.includes("alt"),
    ctrlKey: mod && !appleKeys(),
    metaKey: mod && appleKeys(),
  };
}

function takenByTool(chord: string): boolean {
  return Boolean(toolKeyTable()[chord]) || VARIANT_CHORDS.some((variant) => variantChord(variant) === chord);
}

function remap(event: KeyboardEvent) {
  if (forwarded.has(event)) return;
  const changed = Object.entries(changedShortcuts()).filter(
    ([chord]) => !(VARIANT_CHORDS as readonly string[]).includes(chord),
  );
  if (changed.length === 0 || shouldIgnoreViewerHotkeyTarget(event.target)) return;
  const pressed = eventChord(event);
  if (!pressed) return;
  const own = changed.find(([, pick]) => pick === pressed)?.[0];
  const target = event.target ?? document.body;
  if (own) {
    target.dispatchEvent(forward(event, pressOf(own)));
    return;
  }
  // The old keys of a changed shortcut do nothing, unless a tool took them:
  // then only that tool may answer.
  if (!changed.some(([chord]) => chord === pressed)) return;
  const next = forward(event, { key: "Unidentified" });
  if (!takenByTool(pressed)) return;
  toolPresses.set(next, pressed);
  target.dispatchEvent(next);
}

// On as the viewer's code loads, before any handler a component adds.
if (typeof window !== "undefined") {
  window.addEventListener("keydown", remap, true);
  window.addEventListener("keyup", remap, true);
}
