import { phoneKeyboardInset } from "./phone-foot-inset";

/**
 * Keeps a field above an on-screen keyboard.
 *
 * On a phone the keyboard slides over the bottom of the page. A text box low
 * on the plan sat under it while you typed (KAL-959). This first scrolls the
 * field's own scroll containers (the plan's scroller) by the smallest amount
 * that brings its bottom, plus a margin, above the keyboard, the idea of
 * Survey's revealAboveKeyboard (src/mobile/keyboardViewport.js). When they
 * cannot scroll that far (the whole page fits on screen), the rest is taken
 * by lifting the field's keyboard room (`[data-keyboard-room]`, the plan) with
 * a transform, as Survey's keyboard room does; releaseKeyboardRoom() lowers it
 * again. The field is focused with preventScroll, so WebKit does not pan.
 *
 * The keyboard is read from the visual viewport and, in the phone app's plan
 * page, from native's measure of it (BridgeLook.keyboardInset), whichever
 * covers more.
 */

export const KEYBOARD_ROOM_ATTR = "data-keyboard-room";

/**
 * The iOS keyboard's own motion (Survey's KEYBOARD_MOTION_MS / _EASING in
 * src/mobile/keyboardViewport.js): UIKit says 0.25s but runs a spring that
 * takes about 0.5s on screen. Whatever makes room for the keyboard moves on
 * this clock, so it travels with the keys instead of racing ahead of them.
 */
export const KEYBOARD_MOTION_MS = 500;
export const KEYBOARD_MOTION_EASING = "cubic-bezier(0.38, 0.7, 0.125, 1)";

function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const xAt = (t: number) => ((ax * t + bx) * t + cx) * t;
  const yAt = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 20; i += 1) {
      const v = xAt(t);
      if (Math.abs(v - x) < 1e-4) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return yAt(t);
  };
}

/** KEYBOARD_MOTION_EASING as a function of progress 0..1, for rAF glides. */
export const keyboardEase = cubicBezier(0.38, 0.7, 0.125, 1);

/**
 * Content that moves by a transform instead of scrolling (the plan: pan and
 * zoom are a CSS transform, so it has no scrollTop to spend). Its holder
 * registers one of these; the reveal pans it up like a scroll container and
 * releaseKeyboardRoom() pans back exactly what the reveal took.
 */
export type KeyboardPan = {
  /** Moves the content up by `dy` CSS px (down when negative), gliding on the
   * keyboard's clock. Returns how far it will move. */
  panBy: (dy: number) => number;
  /** How much of the last panBy has not reached the screen yet (mid-glide). */
  pending: () => number;
};

const keyboardPans = new WeakMap<Element, KeyboardPan>();
const panTaken = new Map<Element, number>();

/** Registers `pan` for `holder`; returns the unregister call. */
export function registerKeyboardPan(holder: Element, pan: KeyboardPan): () => void {
  keyboardPans.set(holder, pan);
  return () => {
    if (keyboardPans.get(holder) === pan) keyboardPans.delete(holder);
    panTaken.delete(holder);
  };
}
const LIFT_PROPERTY = "--keyboard-room-lift";

type RevealWindow = Pick<Window, "innerHeight" | "getComputedStyle"> & {
  visualViewport?: Pick<VisualViewport, "height" | "offsetTop"> | null;
};

/** Bottom of the part of the window the keyboard leaves visible, in CSS px. */
export function visibleBottomPx(win: RevealWindow, nativeInset = 0): number {
  const vv = win.visualViewport;
  const fromViewport = vv && vv.height > 0 ? vv.offsetTop + vv.height : win.innerHeight;
  return Math.min(win.innerHeight, fromViewport, win.innerHeight - Math.max(0, nativeInset));
}

function scrollsY(el: Element, win: RevealWindow): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const overflowY = win.getComputedStyle(el).overflowY;
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

function currentLift(room: HTMLElement): number {
  const value = Number.parseFloat(room.style.getPropertyValue(LIFT_PROPERTY));
  return Number.isFinite(value) ? value : 0;
}

/** How far the room is lifted on screen right now, mid-glide included. */
function shownLift(room: HTMLElement, win: RevealWindow): number {
  const transform = win.getComputedStyle(room).transform;
  if (!transform || transform === "none") return 0;
  const plain = /^translateY\((-?[\d.]+)px\)$/.exec(transform);
  if (plain) return Math.max(0, -Number(plain[1]));
  const values = transform.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
  // matrix(a, b, c, d, tx, ty) or matrix3d(..., tx, ty, tz, 1)
  const ty = transform.startsWith("matrix3d") ? values[13] : values[5];
  return ty !== undefined && Number.isFinite(ty) ? Math.max(0, -ty) : 0;
}

function setLift(room: HTMLElement, lift: number) {
  const next = Math.max(0, Math.round(lift));
  if (next === Math.round(currentLift(room))) return;
  room.style.setProperty(LIFT_PROPERTY, String(next));
  room.style.transition = `transform ${KEYBOARD_MOTION_MS}ms ${KEYBOARD_MOTION_EASING}`;
  room.style.transform = next ? `translateY(${-next}px)` : "";
}

/**
 * Moves `field` so its bottom sits `marginPx` above the keyboard: its scroll
 * containers first, then its keyboard room. A field taller than the visible
 * strip keeps its top in view instead. Returns how far it moved in total.
 */
export function revealAboveKeyboard(
  field: Element,
  options: { win?: RevealWindow; marginPx?: number; nativeInset?: number } = {},
): number {
  const win = options.win ?? (typeof window !== "undefined" ? window : null);
  if (!win) return 0;
  const margin = options.marginPx ?? 16;
  const nativeInset =
    options.nativeInset ?? (typeof document !== "undefined" ? phoneKeyboardInset(document.documentElement) : 0);
  const bottom = visibleBottomPx(win, nativeInset);
  const room = field.closest<HTMLElement>(`[${KEYBOARD_ROOM_ATTR}]`);
  if (!(bottom < win.innerHeight - 1)) {
    // The keyboard is down: lower the room again.
    if (room) setLift(room, 0);
    return 0;
  }
  const top = win.visualViewport?.offsetTop ?? 0;
  const rect = field.getBoundingClientRect();
  // Work from where the field sits with the room lowered, so a call made
  // while the room glides never adds a lift on top of one already set.
  const lifted = room ? shownLift(room, win) : 0;
  // A pan still gliding toward a target already set will carry the field
  // that much further up: count it as done.
  let gliding = 0;
  for (let el = field.parentElement; el; el = el.parentElement) {
    const pan = keyboardPans.get(el);
    if (pan) gliding += pan.pending();
  }
  let needed = rect.bottom - gliding + lifted + margin - bottom;
  // Never push the field's top out of the strip above the keyboard.
  needed = Math.min(needed, rect.top - gliding + lifted - (top + margin));
  let moved = 0;
  for (let el = field.parentElement; el && needed > 0.5; el = el.parentElement) {
    if (el === room) break;
    const pan = keyboardPans.get(el);
    if (pan) {
      const step = pan.panBy(needed);
      if (step > 0) panTaken.set(el, (panTaken.get(el) ?? 0) + step);
      moved += step;
      needed -= step;
      continue;
    }
    if (!scrollsY(el, win)) continue;
    const scrollRoom = el.scrollHeight - el.clientHeight - el.scrollTop;
    const step = Math.min(needed, scrollRoom);
    if (step <= 0) continue;
    el.scrollTop += step;
    moved += step;
    needed -= step;
  }
  if (room) {
    const lift = needed > 0.5 ? needed : 0;
    moved += Math.max(0, lift - lifted);
    setLift(room, lift);
  }
  return moved;
}

/** Lowers every lifted keyboard room and pans back what the reveal took
 * (typing ended), on the keyboard's clock. */
export function releaseKeyboardRoom(doc: Document | null = typeof document !== "undefined" ? document : null) {
  for (const [holder, taken] of panTaken) {
    keyboardPans.get(holder)?.panBy(-taken);
  }
  panTaken.clear();
  if (!doc) return;
  for (const room of doc.querySelectorAll<HTMLElement>(`[${KEYBOARD_ROOM_ATTR}]`)) setLift(room, 0);
}

/** The holder a field asks to keep in view with it (a pop-up's Done), as
 * Apple's guide asks: the button that finishes the typing stays above the
 * keyboard too. A field in a form keeps the whole form (its submit button)
 * in view without asking. */
export const KEYBOARD_REVEAL_TARGET_ATTR = "data-keyboard-reveal-target";

function isTypingField(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return !el.readOnly && !el.disabled && /^(|text|search|email|number|tel|url|password)$/i.test(el.type);
  }
  return false;
}

/**
 * Keeps the focused field (or the holder it names with
 * data-keyboard-reveal-target) above the keyboard. Runs when the keyboard
 * comes up and when focus moves while it is up (components/app-viewport.tsx),
 * for every field in the app, not only the plan's text boxes.
 */
export function revealFocusedField(doc: Document | null = typeof document !== "undefined" ? document : null): number {
  const field = doc?.activeElement ?? null;
  if (!isTypingField(field)) return 0;
  const holder = field.closest(`[${KEYBOARD_REVEAL_TARGET_ATTR}]`) ?? field.closest("form");
  if (holder && doc?.defaultView) {
    // Only when the holder fits above the keyboard; a long form keeps the
    // field itself in view instead.
    const win = doc.defaultView;
    const strip = visibleBottomPx(win) - (win.visualViewport?.offsetTop ?? 0);
    if (holder.getBoundingClientRect().height <= strip - 32) return revealAboveKeyboard(holder);
  }
  return revealAboveKeyboard(field);
}
