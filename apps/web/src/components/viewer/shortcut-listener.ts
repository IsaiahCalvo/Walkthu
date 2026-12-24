import { DRAG_CHORDS, KEY_CODES, VARIANT_CHORDS, changedShortcut, changedShortcuts, eventChord, toolPresses } from "./shortcut-remap";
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

/** The drag whose own key is down now, and that key's place on the keyboard. */
let heldDrag: { chord: string; code: string } | null = null;

/** A key the person gave a drag (Zoom to an area, Drag a copy, Move without snapping) only holds. */
function holdsDrag(event: KeyboardEvent): boolean {
  if (event.type === "keyup") {
    if (!heldDrag || event.code !== heldDrag.code) return false;
    heldDrag = null;
    return true;
  }
  if (shouldIgnoreViewerHotkeyTarget(event.target)) return false;
  const pressed = eventChord(event);
  const chord = pressed && DRAG_CHORDS.find((one) => changedShortcut(one) === pressed);
  if (!chord) return false;
  heldDrag = { chord, code: event.code };
  return true;
}

type Held = { mod: boolean; shift: boolean; alt: boolean };
const heldFor = (chord: string): Held => ({
  mod: chord.includes("mod"), shift: chord.includes("shift"), alt: chord.includes("alt"),
});

/** Makes a pointer event read as if just these keys were down, for every handler after this one. */
function readAs(event: MouseEvent, held: Held) {
  const flags = {
    ctrlKey: held.mod && !appleKeys(), metaKey: held.mod && appleKeys(), shiftKey: held.shift, altKey: held.alt,
  };
  for (const [flag, value] of Object.entries(flags)) Object.defineProperty(event, flag, { value, configurable: true });
}

function remapDrag(event: PointerEvent) {
  if (heldDrag) {
    readAs(event, heldFor(heldDrag.chord));
    return;
  }
  // The old keys of a changed drag do nothing on the page. A press with Ctrl
  // or Alt alone may still be a click, which keeps its own job.
  const pressing = event.type !== "pointerdown";
  if (pressing && event.type === "pointermove" && event.buttons === 0) return;
  const mod = event.ctrlKey || event.metaKey;
  const old = DRAG_CHORDS.find((chord) => {
    const keys = heldFor(chord);
    return keys.mod === mod && keys.shift === event.shiftKey && keys.alt === event.altKey;
  });
  if (!old || changedShortcut(old) === null || (!pressing && old !== "mod+shift+drag")) return;
  if (!(event.target instanceof Element) || !event.target.closest('[data-testid="viewer-viewport"]')) return;
  readAs(event, { mod: false, shift: false, alt: false });
}

function remap(event: KeyboardEvent) {
  if (forwarded.has(event)) return;
  if (holdsDrag(event)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  const changed = Object.entries(changedShortcuts()).filter(
    ([chord]) => !(VARIANT_CHORDS as readonly string[]).includes(chord) && !DRAG_CHORDS.includes(chord),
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
  window.addEventListener("blur", () => {
    heldDrag = null;
  });
  for (const type of ["pointerdown", "pointermove", "pointerup"] as const) {
    window.addEventListener(type, remapDrag, true);
  }
}
