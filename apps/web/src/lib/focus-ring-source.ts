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
/** Keys that only change another key; they move nothing and end no watch. */
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);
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

/**
 * How long after a key a focus move still counts as that key's. A dialog or
 * menu can take focus a microtask, a frame or its opening motion later.
 */
export const LATE_FOCUS_MS = 300;

/** Starts listening. Returns a function that stops. */
export function installFocusRingSource(win: Window = window): () => void {
  const doc = win.document;
  // Where focus was when a key that may move it went down. A focus change
  // soon after means the key moved focus.
  let pending: { before: Element | null } | null = null;
  let timer: number | null = null;
  // Where focus was when Space went down: a button presses on Space's key up.
  let spaceFrom: Element | null = null;

  const stopWatching = () => {
    pending = null;
    if (timer !== null) win.clearTimeout(timer);
    timer = null;
  };
  const watch = (before: Element | null) => {
    stopWatching();
    pending = { before };
    timer = win.setTimeout(stopWatching, LATE_FOCUS_MS);
  };

  // A press, leaving the window or hiding the page ends every watch: focus
  // that moves after that is not the key's (Codex, #969).
  const endAll = () => {
    stopWatching();
    spaceFrom = null;
  };
  const onPointerDown = () => {
    endAll();
    setSource(doc, "pointer");
  };
  // Capture on window also sees every element's blur; only the window's own counts.
  const onWindowBlur = (event: FocusEvent) => {
    if (!(event.target as Partial<Node> | null)?.nodeType) endAll();
  };
  const onVisibility = () => {
    if (doc.visibilityState === "hidden") endAll();
  };
  const onFocusIn = () => {
    if (pending && doc.activeElement !== pending.before) {
      stopWatching();
      setSource(doc, "keyboard");
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // A Shift tap while Space is held: the browser still presses on Space up.
    if (MODIFIER_KEYS.has(event.key)) return;
    // A new key ends the last key's watch: an Escape that shuts a box and
    // sends focus back must not count as an earlier Enter's move (Codex, #969).
    stopWatching();
    // Any other key also ends a held Space: Space, Escape, then Space up
    // must not count Escape's focus return as Space's press.
    if (event.key !== " ") spaceFrom = null;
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
    watch(before);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key !== " " || spaceFrom === null) return;
    const before = spaceFrom;
    spaceFrom = null;
    if (doc.activeElement === before) watch(before);
    else setSource(doc, "keyboard");
  };

  const options = { capture: true, passive: true } as const;
  win.addEventListener("pointerdown", onPointerDown, options);
  win.addEventListener("keydown", onKeyDown, options);
  win.addEventListener("keyup", onKeyUp, options);
  win.addEventListener("focusin", onFocusIn, options);
  win.addEventListener("blur", onWindowBlur, options);
  doc.addEventListener("visibilitychange", onVisibility, options);
  return () => {
    stopWatching();
    win.removeEventListener("pointerdown", onPointerDown, options);
    win.removeEventListener("keydown", onKeyDown, options);
    win.removeEventListener("keyup", onKeyUp, options);
    win.removeEventListener("focusin", onFocusIn, options);
    win.removeEventListener("blur", onWindowBlur, options);
    doc.removeEventListener("visibilitychange", onVisibility, options);
  };
}
