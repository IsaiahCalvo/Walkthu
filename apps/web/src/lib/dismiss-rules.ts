"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Dismiss rules: the one answer to "what does a press outside an open thing
 * do?", ported from Survey (src/components/dismissRules.js and
 * docs/DISMISS-RULES.md, owner ruling 2026-09-23).
 *
 * R1 Light popovers never block. Menus, dropdowns, colour cards, tool cards:
 *    a press outside closes the popover AND the same press does its own job
 *    (presses the other button, switches tool, picks the mark). One press.
 * R2 Bare page. A press on the page with nothing under it while a light
 *    popover is open ONLY closes the popover: no stroke, no Node, no cleared
 *    selection. The Pan tool is exempt (it never marks), and wheel, trackpad
 *    and two-finger gestures are never touched. A right-click still works.
 * R3 Typing. While you type in a field inside an open popover, the first
 *    press outside only ends the typing (the field blurs and saves). Other
 *    popover openers, other fields and tool buttons work at once.
 * R4 Blocking windows block. Dialogs and sheets with a scrim: a press on the
 *    scrim only closes the window. They are not registered here; their scrim
 *    catches the press (components/dialog-presence.tsx, PhoneSheet).
 * R5 Escape closes only the topmost popover, the one opened last.
 * R6 One light popover at a time: opening one closes the other in the same
 *    press (it falls out of R1: the press on the second opener is an outside
 *    press for the first).
 *
 * Two window listeners in the capture phase, installed when this module
 * loads, so they run before every canvas listener: pointerdown (R3, then R2)
 * and keydown (R5). Hand-rolled popovers call watchLightPopover, or the
 * useLightPopover hook, for R1 plus their place in the stack.
 */

export type DismissReason = "outside" | "bare-page" | "escape" | "typing-ended";

type Entry = {
  close: (event: Event, reason: DismissReason) => void;
  contains: (target: Element) => boolean;
  escape: boolean;
  /** The field being typed in, if any (R3). */
  typingField?: () => HTMLElement | null;
};

export const elementOf = (target: EventTarget | null | undefined): Element | null => {
  if (!target) return null;
  if (typeof (target as Element).closest === "function") return target as Element;
  return (target as Node).parentElement ?? null;
};

/** A field you type into (the caret lives there). */
export const TYPING_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="color"]):not([type="file"]), textarea, [contenteditable]:not([contenteditable="false"])';

/** R3 exceptions everywhere: another popover's opener, another field, a tool. */
const PASSES_WHILE_TYPING = `[aria-haspopup]:not([aria-haspopup="false"]), [data-dismiss-opener], [data-tool], [data-tool-switch], ${TYPING_SELECTOR}`;

/**
 * Anything on the page that is not bare page: a control, a Node pin, a mark,
 * a handle, an on-page editor. `[data-dismiss-press-through]` is the opt-out
 * for any future on-page control.
 */
const ON_PAGE_TARGET_SELECTOR = [
  "input",
  "textarea",
  "select",
  "button",
  "a[href]",
  "label",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="slider"]',
  '[role="dialog"]',
  '[role="menu"]',
  "[data-pin-id]",
  "[data-dismiss-press-through]",
].join(", ");

/**
 * R2: is this press on the bare page area (nothing under it)? The page area
 * is the viewer's viewport (data-page-surface); inside it a press is bare when
 * it lands on the page itself, the grey around it, or a mark layer's own SVG
 * root (every mark is a child of that root). Pan is exempt.
 */
export function isBarePagePress(event: Event): boolean {
  const el = elementOf(event.target);
  if (!el) return false;
  const surface = el.closest("[data-page-surface]");
  if (!surface) return false;
  if (surface.getAttribute("data-interaction-mode") === "pan") return false;
  if (el.closest(ON_PAGE_TARGET_SELECTOR)) return false;
  const svg = el.closest("svg");
  if (svg) {
    const layerRoot = el === svg && !svg.parentElement?.closest("svg");
    if (!layerRoot) return false;
  }
  return true;
}

export function consumeEvent(event: Event) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

/**
 * Swallow the rest of a press already handled (R2, R3): its moves, its
 * release and the click that follows. Held for as long as the finger or the
 * button is down; the click window opens at release and lasts 300ms.
 */
export function swallowRestOfPress(pointerEvent: PointerEvent | Event, win: Window = window) {
  const pointerId = (pointerEvent as PointerEvent).pointerId;
  const trackPointer = pointerEvent.type === "pointerdown";
  const CLICK_WINDOW_MS = 300;
  let timer = 0;
  const releasePointer = () => {
    win.removeEventListener("pointermove", onPointerRest, true);
    win.removeEventListener("pointerup", onPointerRest, true);
    win.removeEventListener("pointercancel", onPointerRest, true);
  };
  const cleanup = () => {
    releasePointer();
    win.removeEventListener("click", onClick, true);
    win.removeEventListener("dblclick", onClick, true);
    win.clearTimeout(timer);
  };
  const openClickWindow = () => {
    win.addEventListener("click", onClick, true);
    win.addEventListener("dblclick", onClick, true);
    win.clearTimeout(timer);
    timer = win.setTimeout(cleanup, CLICK_WINDOW_MS);
  };
  function onPointerRest(event: Event) {
    const id = (event as PointerEvent).pointerId;
    if (pointerId != null && id != null && id !== pointerId) return;
    consumeEvent(event);
    if (event.type === "pointermove") return;
    releasePointer();
    if (event.type === "pointerup") openClickWindow();
    else cleanup();
  }
  function onClick(event: Event) {
    consumeEvent(event);
    cleanup();
  }
  if (trackPointer) {
    win.addEventListener("pointermove", onPointerRest, true);
    win.addEventListener("pointerup", onPointerRest, true);
    win.addEventListener("pointercancel", onPointerRest, true);
  } else {
    openClickWindow();
  }
}

/* ----------------------------------------------------------- the stack */

const openPopovers: Entry[] = [];

const safeContains = (entry: Entry, target: Element) => {
  try {
    return Boolean(entry.contains(target));
  } catch {
    return false;
  }
};

/** The open field being typed in inside the topmost popover, when this press should only end it (R3). */
function typingPressToEnd(target: Element | null) {
  for (let i = openPopovers.length - 1; i >= 0; i -= 1) {
    const entry = openPopovers[i]!;
    const field = entry.typingField?.();
    if (!field) continue;
    if (!target) return null;
    if (safeContains(entry, target)) return null;
    if (target.closest(PASSES_WHILE_TYPING)) return null;
    if (openPopovers.some((other) => other !== entry && safeContains(other, target))) return null;
    return { entry, field };
  }
  return null;
}

function onWindowPointerDown(event: PointerEvent) {
  if (openPopovers.length === 0) return;
  if (event.isPrimary === false) return; // a pinch's second finger
  if (event.pointerType === "mouse" && event.button !== 0) return; // right-click menus keep working
  const target = elementOf(event.target);
  const typing = typingPressToEnd(target);
  if (typing) {
    consumeEvent(event);
    swallowRestOfPress(event);
    typing.field.blur();
    return;
  }
  if (!isBarePagePress(event)) return;
  // R2: the press only closes. It never reaches the page.
  consumeEvent(event);
  swallowRestOfPress(event);
  for (const entry of [...openPopovers].reverse()) entry.close(event, "bare-page");
}

function onWindowKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  // A field that handles its own Escape (an inline rename) keeps it.
  if (elementOf(event.target)?.closest("[data-own-escape]")) return;
  const entry = openPopovers[openPopovers.length - 1];
  if (!entry || !entry.escape) return;
  consumeEvent(event);
  const field = entry.typingField?.();
  if (field) {
    field.blur();
    return;
  }
  entry.close(event, "escape");
}

type Installed = Window & {
  __walkthruDismissRules?: { down: (e: PointerEvent) => void; key: (e: KeyboardEvent) => void };
  __walkthruDismissRulesInstalled?: boolean;
};

/** Installs the two capture guards once per window (thin forwarders, so a hot reload swaps the logic). */
export function installDismissRules(win: Window | undefined) {
  if (!win) return;
  const w = win as Installed;
  w.__walkthruDismissRules = { down: onWindowPointerDown, key: onWindowKeyDown };
  if (w.__walkthruDismissRulesInstalled) return;
  w.__walkthruDismissRulesInstalled = true;
  win.addEventListener("pointerdown", (event) => w.__walkthruDismissRules?.down(event), true);
  win.addEventListener("keydown", (event) => w.__walkthruDismissRules?.key(event), true);
}

if (typeof window !== "undefined") installDismissRules(window);

/**
 * Register an open light popover in the stack (R2, R3, R5). Returns its
 * removal. Entries stack in the order they open; the last one is topmost.
 */
export function registerLightPopover(entry: Partial<Entry> & Pick<Entry, "close">): () => void {
  installDismissRules(typeof window === "undefined" ? undefined : window);
  const record: Entry = { escape: true, contains: () => false, ...entry };
  openPopovers.push(record);
  return () => {
    const index = openPopovers.indexOf(record);
    if (index !== -1) openPopovers.splice(index, 1);
  };
}

/**
 * The whole contract for a hand-rolled light popover in one call: an outside
 * press closes it and keeps going (R1: pointerdown on document in the capture
 * phase, never consumed), and it takes its place in the stack for R2, R3 and
 * R5. `contains` is the popover's own area, its opener included, so a press
 * on the opener is left to the opener (a toggle). Returns the cleanup.
 */
export function watchLightPopover({
  contains,
  close,
  escape = true,
  typing = true,
}: {
  contains: (target: Element) => boolean;
  close: (event: Event, reason: DismissReason) => void;
  /** False when the popover handles Escape itself. */
  escape?: boolean;
  /** False when a field inside should not hold the first outside press (R3). */
  typing?: boolean;
}): () => void {
  if (typeof document === "undefined") return () => {};
  const inside = (target: EventTarget | null) => {
    const element = elementOf(target);
    try {
      return Boolean(element && contains(element));
    } catch {
      return false;
    }
  };
  let unregister = () => {};
  const typingField = () => {
    if (!typing) return null;
    const active = document.activeElement as HTMLElement | null;
    return active && active !== document.body && inside(active) && active.matches(TYPING_SELECTOR) ? active : null;
  };
  const onDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0 && inside(event.target)) return;
    if (!inside(event.target)) close(event, "outside");
  };
  document.addEventListener("pointerdown", onDown, true);
  unregister = registerLightPopover({ close, contains: (t) => inside(t), escape, typingField });
  return () => {
    document.removeEventListener("pointerdown", onDown, true);
    unregister();
  };
}

/**
 * useLightPopover(open, { refs, close }): while `open`, the popover follows
 * the dismiss rules. `refs` are its own areas (the card, a submenu, the
 * button that opened it).
 */
export function useLightPopover(
  open: boolean,
  {
    refs,
    close,
    escape = true,
    typing = true,
  }: {
    refs: Array<RefObject<Element | null>>;
    close: (reason: DismissReason, event: Event) => void;
    escape?: boolean;
    typing?: boolean;
  },
) {
  const closeRef = useRef(close);
  const refsRef = useRef(refs);
  useEffect(() => {
    closeRef.current = close;
    refsRef.current = refs;
  });
  useEffect(() => {
    if (!open) return undefined;
    return watchLightPopover({
      contains: (target) => refsRef.current.some((ref) => Boolean(ref.current?.contains(target))),
      close: (event, reason) => closeRef.current(reason, event),
      escape,
      typing,
    });
  }, [open, escape, typing]);
}

export const hasOpenLightPopover = () => openPopovers.length > 0;

/** Test seam. */
export const __dismissRulesForTests = {
  openPopovers,
  onWindowPointerDown,
  onWindowKeyDown,
  reset() {
    openPopovers.length = 0;
  },
};
