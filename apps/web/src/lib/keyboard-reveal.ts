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

// A small box drawn on `body` that hangs on something on the plan (the angle
// box of a Rotate handle) can't be found from its parents: it says what it hangs on.
const hangsOn = new WeakMap<Element, Element>();

/** `box` moves with `anchor`, so the plan is panned for a field in it. Returns the undo. */
export function hangOnPlan(box: Element, anchor: Element): () => void {
  hangsOn.set(box, anchor);
  return () => void hangsOn.delete(box);
}

const carrierOf = (el: Element): Element | null => hangsOn.get(el) ?? el.parentElement;

function roomOf(field: Element): HTMLElement | null {
  for (let el: Element | null = field; el; el = carrierOf(el)) {
    if (el instanceof HTMLElement && el.hasAttribute(KEYBOARD_ROOM_ATTR)) return el;
  }
  return null;
}

const LIFT_PROPERTY = "--keyboard-room-lift";

type RevealWindow = Pick<Window, "innerHeight" | "getComputedStyle"> & {
  visualViewport?: Pick<VisualViewport, "height" | "offsetTop"> | null;
};

/** Bottom of the part of the window the keyboard leaves visible, in CSS px. */
export function visibleBottomPx(
  win: RevealWindow,
  nativeInset = typeof document !== "undefined" ? phoneKeyboardInset() : 0,
): number {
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
  options: { win?: RevealWindow; marginPx?: number; nativeInset?: number; glide?: boolean; back?: boolean } = {},
): number {
  const win = options.win ?? (typeof window !== "undefined" ? window : null);
  if (!win) return 0;
  const margin = options.marginPx ?? 16;
  const bottom = visibleBottomPx(win, options.nativeInset);
  const room = roomOf(field);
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
  for (let el = carrierOf(field); el; el = carrierOf(el)) {
    const pan = keyboardPans.get(el);
    if (pan) gliding += pan.pending();
    else if (listGlides.has(el)) gliding += scrollGoal(el) - el.scrollTop;
  }
  const list = field instanceof HTMLElement ? dialogList(field, win) : null;
  let needed = rect.bottom - gliding + lifted + margin + buttonOver(list, field, win) - bottom;
  // Never push the field's top out of the strip above the keyboard.
  needed = Math.min(needed, rect.top - gliding + lifted - (top + margin));
  // Nor under the head of the window whose list it scrolls in: with a short
  // strip its first line shows, not its last. Both ride up with the window.
  if (list) needed = Math.min(needed, rect.top - gliding - (list.getBoundingClientRect().top + DIALOG_GAP_PX));
  let moved = 0;
  // A turned phone lays the plan out again and can take its text box up behind
  // the bars: it comes back to where a covered one would stand.
  const under = options.back && !list && field instanceof HTMLElement ? rect.top - gliding - planTop(field, win) - DIALOG_GAP_PX : 0;
  if (under < 0) {
    let down = Math.min(rect.bottom - gliding + margin - bottom, under);
    for (let el = carrierOf(field); el && el !== room && down < -0.5; el = carrierOf(el)) {
      const pan = keyboardPans.get(el);
      const at = scrollGoal(el);
      const step = pan ? pan.panBy(down) : scrollsY(el, win) ? Math.max(down, -at) : 0;
      if (pan) panTaken.set(el, (panTaken.get(el) ?? 0) + step);
      else if (step) glideList(el, at + step);
      moved += step;
      down -= step;
    }
    return moved;
  }
  let inner = 0; // how far the lists passed so far take the field up in the next one
  for (let el = carrierOf(field); el && needed > 0.5; el = carrierOf(el)) {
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
    const at = scrollGoal(el);
    // A list inside a list takes the field no further than under its own head
    // (a template's Node card, below the Categories on an iPad): the list
    // around it does the rest.
    inner += at - el.scrollTop;
    const headroom = rect.top - inner - el.getBoundingClientRect().top - DIALOG_GAP_PX;
    const step = Math.min(needed, el.scrollHeight - el.clientHeight - at, headroom);
    if (step <= 0) continue;
    inner += step;
    if (options.glide) glideList(el, at + step);
    else el.scrollTop = at + step;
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

// A dialog in the middle of the screen has nothing to scroll: it is raised as
// Survey's liftHolders does (src/mobile/keyboardViewport.js), whole when it
// fits above the keyboard, so its buttons stay in sight. A sheet stands on the
// keyboard by itself, and a comment's card moves with the plan it hangs on.
// A Node's pop-up lies over the plan, not in it, so panning can't reach it
// either: it asks to be raised with data-keyboard-lifts (KAL-1018).
const DIALOG = '[role="dialog"], [role="alertdialog"], [data-keyboard-lifts]';
const MOVES_ITSELF = ".phone-sheet, [data-pin-card]";
const DIALOG_LABEL_PX = 32;
const DIALOG_GAP_PX = 8;
const DIALOG_MAX_SHARE = 0.7;
const WHOLE_SCREEN_SHARE = 0.9;
/** As much of a tall text box as must show over the keys. */
const FIELD_ROOM_PX = 64;
/** Less than this under a window's list is its padding, not a row of buttons. */
const FOOT_PX = 40;
const dialogLifts = new Map<HTMLElement, number>();

function shownTranslateY(el: HTMLElement, win: RevealWindow): number {
  const value = win.getComputedStyle(el).translate;
  if (!value || value === "none") return 0;
  return Number.parseFloat(value.split(" ")[1] ?? "") || 0;
}

function moveDialog(dialog: HTMLElement, win: RevealWindow, to: number) {
  const from = shownTranslateY(dialog, win);
  dialog.style.translate = to ? `0 ${to}px` : "";
  if (Math.abs(from - to) < 0.5 || typeof dialog.animate !== "function") return;
  if (reducedMotion()) return;
  dialog.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], {
    duration: KEYBOARD_MOTION_MS,
    easing: KEYBOARD_MOTION_EASING,
  });
}

function dropDialogLifts(win: RevealWindow, keep: HTMLElement | null = null) {
  for (const dialog of [...dialogLifts.keys()]) {
    if (dialog === keep) continue;
    dialogLifts.delete(dialog);
    moveDialog(dialog, win, 0);
  }
}

/** The list a field scrolls in inside its window or phone sheet, if it has one. */
function dialogList(field: HTMLElement, win: RevealWindow): HTMLElement | null {
  const dialog = field.closest(".phone-sheet") ?? (field.closest(MOVES_ITSELF) ? null : field.closest(DIALOG));
  if (!dialog) return null;
  for (let el = field.parentElement; el && dialog.contains(el); el = el.parentElement) {
    if (scrollsY(el, win)) return el;
  }
  return null;
}

/** How much of a drawer's list its button covers: it stands over the rows (SheetForm.css). */
function buttonOver(list: HTMLElement | null, field: Element, win: RevealWindow): number {
  const foot = list?.querySelector<HTMLElement>(".sheet-actions");
  return foot && !foot.contains(field) && win.getComputedStyle(foot).position === "sticky" ? foot.offsetHeight : 0;
}

/** Where the plan starts to show under the bars: a Node's pop-up raised past
 * this would take its field behind them. */
function planTop(card: HTMLElement, win: RevealWindow): number {
  let top = 0;
  for (let el = card.parentElement; el; el = el.parentElement) {
    if (/clip|hidden|auto|scroll/.test(win.getComputedStyle(el).overflowY)) top = Math.max(top, el.getBoundingClientRect().top);
  }
  for (const row of card.ownerDocument.querySelectorAll('[data-testid="viewer-tool-subrow"]')) {
    top = Math.max(top, row.getBoundingClientRect().bottom);
  }
  return top;
}

// A pop-up can grow or be cut to its room after its field takes the focus (a
// Node's note opens): then it is measured again.
let sizeWatch: { dialog: HTMLElement; observer: ResizeObserver } | null = null;

function watchDialogSize(dialog: HTMLElement | null) {
  if (sizeWatch?.dialog === dialog) return;
  sizeWatch?.observer.disconnect();
  sizeWatch = null;
  if (!dialog || typeof ResizeObserver === "undefined") return;
  let height = dialog.offsetHeight;
  const observer = new ResizeObserver(() => {
    if (dialog.offsetHeight === height) return;
    height = dialog.offsetHeight;
    if (dialog.contains(dialog.ownerDocument.activeElement)) revealFocusedField(dialog.ownerDocument);
  });
  observer.observe(dialog);
  sizeWatch = { dialog, observer };
}

function setDialogLift(dialog: HTMLElement, win: RevealWindow, lift: number): number {
  if (lift === (dialogLifts.get(dialog) ?? 0)) return 0;
  if (lift) dialogLifts.set(dialog, lift);
  else dialogLifts.delete(dialog);
  moveDialog(dialog, win, -lift);
  return lift;
}

function againWhenStill(dialog: HTMLElement) {
  const moving = dialog.getAnimations?.().filter((animation) => animation.playState === "running") ?? [];
  if (!moving.length) return;
  void Promise.allSettled(moving.map((animation) => animation.finished)).then(() => {
    if (dialog.contains(dialog.ownerDocument.activeElement)) revealFocusedField(dialog.ownerDocument);
  });
}

/** The window a field is in, else the small box that floats over the page with
 * it (Add label), as Survey's liftHolderOf finds it. */
function liftHolder(field: HTMLElement, win: RevealWindow): HTMLElement | null {
  if (field.closest(MOVES_ITSELF)) return null;
  const dialog = field.closest<HTMLElement>(DIALOG);
  if (dialog) return dialog;
  for (let el = field.parentElement; el && el !== el.ownerDocument.body; el = el.parentElement) {
    if (keyboardPans.has(el) || hangsOn.has(el) || el.hasAttribute(KEYBOARD_ROOM_ATTR)) return null;
    if (win.getComputedStyle(el).position !== "fixed") continue;
    return el.getBoundingClientRect().height <= win.innerHeight * DIALOG_MAX_SHARE ? el : null;
  }
  return null;
}

function liftDialog(field: HTMLElement, win: RevealWindow): number {
  const dialog = liftHolder(field, win);
  dropDialogLifts(win, dialog);
  watchDialogSize(dialog);
  if (!dialog) return 0;
  const box = dialog.getBoundingClientRect();
  const shown = shownTranslateY(dialog, win);
  // One something else already moves with `translate` is left to it: a pop-up
  // that is still sliding open is measured once it stands still.
  if (!(box.height > 0)) return 0;
  if (shown && !dialogLifts.has(dialog)) {
    againWhenStill(dialog);
    return 0;
  }
  const clear = visibleBottomPx(win);
  // A window that fills the screen scrolls inside. On a phone on its side its
  // head can leave the list no room over the keys: then the head goes up out of
  // the way, as far as the field needs.
  if (box.height > win.innerHeight * DIALOG_MAX_SHARE) {
    const list = dialogList(field, win);
    if (!list || !(clear < win.innerHeight - 1)) return 0;
    const head = list.getBoundingClientRect().top - shown;
    const room = DIALOG_GAP_PX + Math.min(field.getBoundingClientRect().height, FIELD_ROOM_PX) + 16;
    return setDialogLift(dialog, win, Math.round(Math.max(0, Math.min(head + room - clear, head - DIALOG_GAP_PX))));
  }
  // Where the field ends up once a list still gliding inside the window stops.
  let gliding = 0;
  for (let el = field.parentElement; el && dialog.contains(el); el = el.parentElement) {
    if (listGlides.has(el)) gliding += scrollGoal(el) - el.scrollTop;
  }
  const at = field.getBoundingClientRect();
  const fieldTop = at.top - shown - gliding;
  const want = Math.max(box.bottom - shown + DIALOG_GAP_PX, at.bottom - shown - gliding + 16) - clear;
  // Too tall for the room left (a small phone): the title may leave by the top
  // when that keeps the field and the button under it both in sight.
  const fits = want <= fieldTop - DIALOG_LABEL_PX;
  const most = dialog.hasAttribute("data-keyboard-lifts")
    ? fieldTop - planTop(dialog, win) - 4
    : Number.POSITIVE_INFINITY;
  const lift = Math.round(Math.max(0, Math.min(most, fits ? want : Math.min(want, box.top - shown - DIALOG_GAP_PX))));
  return setDialogLift(dialog, win, lift);
}

/**
 * A window whose buttons stand under its field (Rename) or its list (Invite)
 * rises until they stand on the keyboard, as far as its field can go up, so the
 * field and the button that sends it show together, as in Survey. Its title may
 * leave by the top. False when that would leave the field covered, or when the
 * buttons scroll with a list.
 */
function raiseToFoot(field: HTMLElement, win: RevealWindow): boolean {
  const dialog = field.closest(MOVES_ITSELF) ? null : field.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  const clear = visibleBottomPx(win);
  if (!dialog || !(clear < win.innerHeight - 1)) return false;
  const box = dialog.getBoundingClientRect();
  const shown = shownTranslateY(dialog, win);
  if (!(box.height > 0) || (shown && !dialogLifts.has(dialog))) return false;
  const list = dialogList(field, win);
  const share = box.height / win.innerHeight;
  // With no list to scroll, any window short of the whole screen goes up whole.
  if (!list) {
    if (share > WHOLE_SCREEN_SHARE) return false;
  } else if (share <= DIALOG_MAX_SHARE || list === dialog || box.bottom - list.getBoundingClientRect().bottom < FOOT_PX) {
    return false;
  }
  // With the button that finishes it: Document access cut "Make link" in half.
  if (list) showInList(finishOf(field, list), win, field);
  const at = field.getBoundingClientRect();
  const top = at.top - shown - (list ? scrollGoal(list) - list.scrollTop : 0);
  const want = box.bottom - shown + DIALOG_GAP_PX - clear;
  // The field keeps room for a label over it, unless the buttons need that too.
  const most = top - DIALOG_GAP_PX;
  let lift = Math.round(Math.max(0, want <= most ? want : Math.min(want, most - DIALOG_LABEL_PX)));
  // The buttons can't come up and the field shows already (Manage team's
  // search): the window keeps its title.
  if (lift < Math.round(want) && top + at.height + DIALOG_GAP_PX <= clear) {
    if (list) return false;
    lift = 0;
  }
  if (top + Math.min(at.height, FIELD_ROOM_PX) - lift + DIALOG_GAP_PX > clear) return false;
  dropDialogLifts(win, dialog);
  watchDialogSize(dialog);
  setDialogLift(dialog, win, lift);
  return true;
}

// A list that ends under the keyboard can't scroll its last fields above it.
// It gets the covered part as spare room at its end (Survey's applyFieldRooms),
// and gives it back when the typing ends.
type ListRoom = { px: number; padding: string; maxHeight: string; from: number };
const listRooms = new Map<HTMLElement, ListRoom>();
const listGlides = new Map<Element, { to: number; stop: () => void }>();

function scrollGoal(el: Element): number {
  return listGlides.get(el)?.to ?? el.scrollTop;
}

function reducedMotion(): boolean {
  return typeof window === "undefined" || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

/** Scrolls a list on the keyboard's clock. A finger that drags it takes over; a
 * tap (on the field that is on its way) does not. */
function glideList(el: Element, to: number, done?: () => void) {
  listGlides.get(el)?.stop();
  const from = el.scrollTop;
  if (reducedMotion() || Math.abs(to - from) < 1) {
    el.scrollTop = to;
    done?.();
    return;
  }
  const start = performance.now();
  let frame = 0;
  const stop = () => {
    window.cancelAnimationFrame(frame);
    el.removeEventListener("touchmove", finger);
    listGlides.delete(el);
  };
  const finger = () => {
    stop();
    done?.();
  };
  const step = () => {
    const t = (performance.now() - start) / KEYBOARD_MOTION_MS;
    el.scrollTop = from + (to - from) * keyboardEase(t);
    if (t < 1) {
      frame = window.requestAnimationFrame(step);
      return;
    }
    stop();
    done?.();
  };
  el.addEventListener("touchmove", finger, { passive: true });
  listGlides.set(el, { to, stop });
  frame = window.requestAnimationFrame(step);
}

function giveListRooms(field: HTMLElement, win: RevealWindow) {
  // A sheet stands on the keyboard by itself; a Node's pop-up is raised whole.
  if (field.closest(".phone-sheet, [data-keyboard-lifts]")) return;
  const clear = visibleBottomPx(win);
  if (!(clear < win.innerHeight - 1)) return;
  for (let el = field.parentElement; el && el !== el.ownerDocument.body; el = el.parentElement) {
    if (keyboardPans.has(el)) return;
    const style = win.getComputedStyle(el);
    if (!/auto|scroll|overlay/.test(style.overflowY)) continue;
    giveListRoom(el, win, el.getBoundingClientRect().bottom - clear);
  }
}

function giveListRoom(el: HTMLElement, win: RevealWindow, covered: number) {
  const held = listRooms.get(el);
  const px = Math.ceil(covered);
  if (px <= (held?.px ?? 0)) return;
  const room = held ?? { px: 0, padding: el.style.paddingBottom, maxHeight: el.style.maxHeight, from: el.scrollTop };
  const own = (Number.parseFloat(win.getComputedStyle(el).paddingBottom) || 0) - room.px;
  // The list keeps its size: only what it can scroll grows.
  el.style.maxHeight = `${el.getBoundingClientRect().height}px`;
  el.style.paddingBottom = `${own + px}px`;
  listRooms.set(el, { ...room, px });
}

const LIST_DEPTH = 8;

/** A list of rows, full or not: what a search finds can fill it later. A strip that only scrolls sideways is none. */
function isRowList(el: HTMLElement, win: RevealWindow): boolean {
  if (el instanceof HTMLTextAreaElement || el.clientHeight <= 40) return false;
  if (el.scrollWidth > el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) return false;
  return /auto|scroll|overlay/.test(win.getComputedStyle(el).overflowY);
}

/** The list a window's search is over stands under the field, not round it (the
 * file window). Its last rows need the same room, or no finger can bring them
 * out from under the keys. */
function giveResultsRoom(field: HTMLElement, win: RevealWindow) {
  const dialog = field.closest(MOVES_ITSELF) ? null : field.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  const clear = visibleBottomPx(win);
  if (!dialog || !(clear < win.innerHeight - 1)) return;
  // Where the window stands once its own lift is done.
  const rising = (dialogLifts.get(dialog) ?? 0) + shownTranslateY(dialog, win);
  const visit = (node: Element, depth: number) => {
    for (const el of node.children) {
      if (!(el instanceof HTMLElement)) continue;
      if (!el.contains(field) && isRowList(el, win)) giveListRoom(el, win, el.getBoundingClientRect().bottom - rising - clear);
      else if (depth < LIST_DEPTH) visit(el, depth + 1);
    }
  };
  visit(dialog, 0);
}

function dropListRooms() {
  for (const [el, room] of [...listRooms]) {
    listRooms.delete(el);
    const giveBack = () => {
      if (listRooms.has(el)) return;
      el.style.paddingBottom = room.padding;
      el.style.maxHeight = room.maxHeight;
    };
    const end = Math.max(0, el.scrollHeight - room.px - el.clientHeight);
    glideList(el, Math.min(room.from, end), giveBack);
  }
}

/** The lists' spare rooms were measured for the old size: measured afresh,
 * each still knowing where it goes back to when the typing ends. */
function refitListRooms(field: HTMLElement, win: RevealWindow) {
  const held = [...listRooms];
  if (!held.length) return;
  const at = held.map(([el]) => el.scrollTop);
  for (const [el, room] of held) {
    listRooms.delete(el);
    el.style.paddingBottom = room.padding;
    el.style.maxHeight = room.maxHeight;
  }
  giveListRooms(field, win);
  held.forEach(([el, room], i) => {
    const fresh = listRooms.get(el);
    if (fresh) listRooms.set(el, { ...fresh, from: room.from });
    el.scrollTop = at[i] ?? 0;
  });
}

const TURN_SETTLES_MS = 1500;
const STILL_FRAMES = 3;
let turnFrame = 0;
/** The phone is being turned: nothing moves until the field stands still. */
let turning = false;
let turned = false;

/**
 * The phone is turned (or the window sized) while a field has the focus. What
 * holds the field takes its new place some frames later: a sheet its new
 * height, a Node's pop-up its new spot. So the field is looked for each time
 * it comes to rest, not once at the turn, when it was still in its old place.
 */
export function revealAfterTurn(doc: Document = document) {
  const win = doc.defaultView;
  if (!win || !isTypingField(doc.activeElement)) return;
  win.cancelAnimationFrame(turnFrame);
  const until = performance.now() + TURN_SETTLES_MS;
  let last = "";
  let shownFor = "";
  let still = 0;
  turning = turned = true;
  const step = () => {
    turnFrame = 0;
    const field = doc.activeElement;
    if (!isTypingField(field)) {
      turning = turned = false;
      return;
    }
    const holder = liftHolder(field, win);
    const at = field.getBoundingClientRect();
    const top = at.top - (holder ? shownTranslateY(holder, win) : 0);
    const place = [top, at.height, visibleBottomPx(win)].map(Math.round).join();
    still = place === last ? still + 1 : 0;
    last = place;
    const over = performance.now() >= until;
    if ((still === STILL_FRAMES || over) && place !== shownFor) {
      shownFor = place;
      turning = false;
      refitListRooms(field, win);
      revealFocusedField(doc);
    }
    if (over) turned = false;
    else turnFrame = win.requestAnimationFrame(step);
  };
  turnFrame = win.requestAnimationFrame(step);
}

/** Lowers every lifted keyboard room and pans back what the reveal took
 * (typing ended), on the keyboard's clock. */
export function releaseKeyboardRoom(doc: Document | null = typeof document !== "undefined" ? document : null) {
  for (const [holder, taken] of panTaken) {
    keyboardPans.get(holder)?.panBy(-taken);
  }
  panTaken.clear();
  if (typeof window !== "undefined") dropDialogLifts(window);
  watchDialogSize(null);
  dropListRooms();
  if (!doc) return;
  for (const room of doc.querySelectorAll<HTMLElement>(`[${KEYBOARD_ROOM_ATTR}]`)) setLift(room, 0);
}

/** The holder a field asks to keep in view with it (a pop-up's Done), as
 * Apple's guide asks: the button that finishes the typing stays above the
 * keyboard too. A field in a form keeps the whole form (its submit button)
 * in view without asking. With the value "list" it is a search over its
 * results: the search goes to the top of the sheet, so the rows it finds show
 * between it and the keyboard. */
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
  if (turning || !isTypingField(field)) return 0;
  if (doc?.defaultView && raiseToFoot(field, doc.defaultView)) {
    giveResultsRoom(field, doc.defaultView);
    return 0;
  }
  if (doc?.defaultView) giveListRooms(field, doc.defaultView);
  const moved = revealFieldOrHolder(field, doc) + (doc?.defaultView ? liftDialog(field, doc.defaultView) : 0);
  if (doc?.defaultView) giveResultsRoom(field, doc.defaultView);
  return moved;
}

/** What `list` must show with `field`: the group it is marked to move with, or the form's button when that is in the list too. */
function finishOf(field: HTMLElement, list: HTMLElement): HTMLElement {
  const group = field.closest<HTMLElement>(`[${KEYBOARD_REVEAL_TARGET_ATTR}]`);
  if (group && group.getAttribute(KEYBOARD_REVEAL_TARGET_ATTR) !== "list") return group;
  const form = field.closest("form");
  const button = form && formButton(field, form);
  return button && list.contains(button) ? button : field;
}

/** Brings `target` out from under the foot of the window's list it is in, as far as `keep` stays under the list's top. */
function showInList(target: HTMLElement, win: RevealWindow, keep: HTMLElement = target) {
  const list = dialogList(target, win);
  if (!list) return;
  const box = list.getBoundingClientRect();
  const at = target.getBoundingClientRect();
  const from = scrollGoal(list);
  const gliding = from - list.scrollTop;
  const under = at.bottom - gliding - box.bottom;
  const room = keep.getBoundingClientRect().top - gliding - box.top;
  const to = Math.min(from + Math.min(under + DIALOG_GAP_PX, room), list.scrollHeight - list.clientHeight);
  if (under > 0.5 && to > from) glideList(list, to);
}

/** The button that sends `form`, when it stands under `field` (Survey's formButtonBottom). */
function formButton(field: HTMLElement, form: Element): HTMLElement | null {
  if (!(form instanceof HTMLFormElement)) return null;
  const button = form.querySelector<HTMLElement>('button[type="submit"], button:not([type]), input[type="submit"]');
  const at = button?.getBoundingClientRect();
  return button && at && at.height > 0 && at.bottom > field.getBoundingClientRect().bottom ? button : null;
}

function revealFieldOrHolder(field: HTMLElement, doc: Document | null): number {
  const holder = field.closest(`[${KEYBOARD_REVEAL_TARGET_ATTR}]`) ?? field.closest("form");
  if (holder && doc?.defaultView) {
    // Only when the holder fits above the keyboard; a long form keeps the
    // field itself in view instead.
    const win = doc.defaultView;
    const strip = visibleBottomPx(win) - (win.visualViewport?.offsetTop ?? 0);
    if (holder.getBoundingClientRect().height <= strip - 32) {
      if (holder instanceof HTMLElement) showInList(holder, win);
      return revealAboveKeyboard(holder, { glide: true });
    }
    const button = formButton(field, holder);
    if (button) {
      // A long form: the field with the button that sends it, when those two fit.
      const list = dialogList(field, win);
      const top = Math.max(win.visualViewport?.offsetTop ?? 0, list?.getBoundingClientRect().top ?? 0);
      const from = field.getBoundingClientRect();
      if (button.getBoundingClientRect().bottom - from.top <= visibleBottomPx(win) - top - 32) {
        return revealAboveKeyboard(button, { glide: true });
      }
    }
  }
  if (doc?.defaultView) {
    if (holder instanceof HTMLElement && holder.getAttribute(KEYBOARD_REVEAL_TARGET_ATTR) === "list") showInList(holder, doc.defaultView);
    showInList(field, doc.defaultView);
  }
  return revealAboveKeyboard(field, { glide: true, back: turned });
}
