/**
 * Draws the keyboard focus ring only while the user is moving focus with the
 * keyboard (docs/suite/SUITE-RULES.md, "One look for every control"). Same
 * rule as Survey's src/utils/focusRingSource.js.
 *
 * Chrome lights :focus-visible on a clicked button the moment any key goes
 * down while it holds focus (a tool shortcut, Delete, Escape), so a mouse user
 * who uses shortcuts gets rings at random. Here a press (mouse, pen or finger)
 * turns rings off; Tab, or an arrow / Home / End / Page key that moves focus,
 * turns them back on. Enter and Space count too, but only when they move
 * focus (they open a dialog or a menu that takes it, #969). Escape and every
 * other key leave the choice alone: a mouse user who shuts a menu with Escape
 * must not get a ring on its opener (owner's report, 2026-10-26).
 *
 * Published as <html data-focus-ring="pointer|keyboard">; globals.css reads
 * it. No attribute until the first input, so the browser's own rule applies
 * at start.
 */

const ROOT_ATTRIBUTE = "data-focus-ring";
const NAVIGATION_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
/** Keys that press the focused control. Space presses on key up. */
const ACTIVATION_KEYS = new Set(["Enter", " "]);

export type FocusKeySource = "keyboard" | "maybe-keyboard" | null;

type KeyLike = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">;

/** Which source a keydown says, or null when it says nothing. */
export function focusSourceFromKey(event: KeyLike): FocusKeySource {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.key === "Tab") return "keyboard";
  return NAVIGATION_KEYS.has(event.key) || ACTIVATION_KEYS.has(event.key) ? "maybe-keyboard" : null;
}

function setSource(doc: Document, source: "pointer" | "keyboard") {
  const root = doc.documentElement;
  if (root.getAttribute(ROOT_ATTRIBUTE) !== source) {
    root.setAttribute(ROOT_ATTRIBUTE, source);
  }
}

/** Starts listening. Returns a function that stops. */
export function installFocusRingSource(win: Window = window): () => void {
  const doc = win.document;
  // The element that held focus when a navigation key went down; a focus
  // change in that same task means the key moved focus.
  let pendingKeyFocus: Element | null = null;
  let timer: number | null = null;

  const onPointerDown = () => {
    pendingKeyFocus = null;
    spaceFrom = null;
    setSource(doc, "pointer");
  };
  // A focus change in the task after the key means the key moved focus.
  const checkSoon = (before: Element | null) => {
    if (timer !== null) win.clearTimeout(timer);
    pendingKeyFocus = before;
    timer = win.setTimeout(() => {
      timer = null;
      if (pendingKeyFocus === before && doc.activeElement !== before) {
        setSource(doc, "keyboard");
      }
      pendingKeyFocus = null;
    }, 0);
  };
  // Where focus was when Space went down: a button presses on Space's key up.
  let spaceFrom: Element | null = null;
  const onKeyDown = (event: KeyboardEvent) => {
    const source = focusSourceFromKey(event);
    if (source === "keyboard") {
      setSource(doc, "keyboard");
      return;
    }
    if (source !== "maybe-keyboard") return;
    // An arrow key only counts when it moves focus (a menu, a list). On the
    // plan it pans the page and must not light the toolbar.
    const before = doc.activeElement;
    if (event.key === " ") spaceFrom = before;
    checkSoon(before);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key !== " " || spaceFrom === null) return;
    const before = spaceFrom;
    spaceFrom = null;
    if (doc.activeElement === before) checkSoon(before);
    else setSource(doc, "keyboard");
  };

  const options = { capture: true, passive: true } as const;
  win.addEventListener("pointerdown", onPointerDown, options);
  win.addEventListener("keydown", onKeyDown, options);
  win.addEventListener("keyup", onKeyUp, options);
  return () => {
    if (timer !== null) win.clearTimeout(timer);
    win.removeEventListener("pointerdown", onPointerDown, options);
    win.removeEventListener("keydown", onKeyDown, options);
    win.removeEventListener("keyup", onKeyUp, options);
  };
}
