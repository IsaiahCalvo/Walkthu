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
  room.style.transition = "transform 250ms cubic-bezier(0.33, 1, 0.68, 1)";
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
  let needed = rect.bottom + lifted + margin - bottom;
  // Never push the field's top out of the strip above the keyboard.
  needed = Math.min(needed, rect.top + lifted - (top + margin));
  let moved = 0;
  for (let el = field.parentElement; el && needed > 0.5; el = el.parentElement) {
    if (el === room) break;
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

/** Lowers every lifted keyboard room (typing ended). */
export function releaseKeyboardRoom(doc: Document | null = typeof document !== "undefined" ? document : null) {
  if (!doc) return;
  for (const room of doc.querySelectorAll<HTMLElement>(`[${KEYBOARD_ROOM_ATTR}]`)) setLift(room, 0);
}
