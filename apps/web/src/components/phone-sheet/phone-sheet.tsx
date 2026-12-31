"use client";

import { CloseIcon } from "@/components/ui/action-icons";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useBackLayer } from "@/lib/back-layer";
import { registerModalLayer } from "@/lib/dismiss-rules";
import { tabStops } from "@/lib/menu-keyboard";
import { prefersReducedMotion } from "@/lib/motion";
import {
  SHEET_CLOSE_MS,
  SHEET_DISMISS_DY,
  SHEET_DISMISS_VY,
  SHEET_EASE,
  SHEET_OPEN_MS,
  SHEET_SLOP_PX,
  SHEET_SWAP_MS,
  SHEET_VELOCITY_STALE_MS,
  chooseRelease,
  commitTypingIn,
  currentTranslate,
  isForeignGesture,
  releaseOutcome,
  scrollersBetween,
  springTo,
  swallowNextClick,
  type Detent,
} from "./sheet-motion";
import "./phone-sheet.css";

export { SHEET_DISMISS_DY, SHEET_DISMISS_VY, releaseOutcome };

/**
 * The phone's bottom sheet, after Survey's (src/mobile/useMobileSheetMotion.js
 * and useSheetFocus.js): one motion source for the whole arc.
 *
 *  - It rises from the bottom edge over 450ms on the iOS sheet curve and
 *    leaves over 220ms on the same curve, at full opacity (sheet-motion.ts).
 *  - Swipe down anywhere on it (Survey's "SWIPE DOWN ANYWHERE"): a row, a
 *    button, the head. A list scrolled down scrolls first; once it reaches
 *    its top, the pull hands over to the sheet. Sideways moves, grips,
 *    sliders and the field you type in are left alone. A mouse or pen drags
 *    the handle or the head.
 *  - Let go past SHEET_DISMISS_DY, or flick down faster than
 *    SHEET_DISMISS_VY, and it closes, carrying the flick's speed; otherwise
 *    it settles on a spring from the finger's own speed.
 *  - A browse sheet (`expandable`) has Survey's two heights: Standard
 *    (448px) and Full. A pull up goes to Full, typing in it goes to Full, and
 *    from Full a swipe down steps to Standard; the next one closes.
 *  - A sheet that holds several panels (`contentKey`) stays put when the
 *    panel changes and fades the new one through.
 *  - A dimmed backdrop stands behind it: a tap there closes it.
 *  - Closing it first ends the typing in it, so a field that saves when you
 *    leave it keeps what you typed (Survey KAL-461).
 *  - It is modal: focus moves to its first button (never a field, which would
 *    throw up the keyboard), Tab stays inside, Escape closes it, and focus
 *    goes back to what had it.
 *  - The back gesture closes it before it leaves the page (lib/back-layer.ts).
 *  - It keeps clear of the home bar and the notch on its own.
 *  - A sheet whose panels must live on while it is shut (`keepMounted`:
 *    the Pages, Search and Bookmarks hub, whose Comments panel listens for
 *    requests to open it) stays in the page, hidden, inert and out of the
 *    accessibility tree, instead of unmounting.
 *  - `head` puts the sheet's own row (the hub's tabs) under the handle in
 *    place of the title and the cross, as Survey's hub has no title and no
 *    cross (owner 2026-09-30: a phone sheet closes by a tap outside, a swipe
 *    down or Back). `flush` hands the body's room to panels that scroll
 *    their own lists.
 */

/**
 * Whether a closing sheet may hand focus back: only while focus is still in
 * it, or fell to the page when it left. Focus that moved on to something
 * else (another panel's button) stays there.
 */
export function focusStayedWithSheet(sheet: HTMLElement | null, active: Element | null = document.activeElement) {
  if (!active || active === document.body || active === document.documentElement) return true;
  if (!active.isConnected) return true;
  return Boolean(sheet?.contains(active));
}

/** Scrolls `scroller` (only) so `target` sits inside it, with a little room. */
export function revealInScroller(scroller: HTMLElement, target: HTMLElement, margin = 12) {
  const box = scroller.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  if (rect.bottom + margin > box.bottom) {
    scroller.scrollTop += rect.bottom + margin - box.bottom;
  } else if (rect.top - margin < box.top) {
    scroller.scrollTop -= box.top - (rect.top - margin);
  }
}

type Phase = "closed" | "entering" | "open" | "closing";

/** How far down the sheet is drawn right now (mid-slide included), in px, or null. */
export function currentTranslateY(element: HTMLElement): number | null {
  return currentTranslate(element, "y");
}

/** The drag's clock: one source for every sample. */
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** A flick's close keeps the finger's speed (Survey's SHEET_FLING_*), held to
 * 140-200ms: Drawboard's swipe close is gone ~170ms after the lift (KAL-969). */
const FLING_EASE = "cubic-bezier(0.2, 0.6, 0.35, 1)";
function flingMs(height: number, velocity: number): number {
  return Math.round(Math.min(200, Math.max(140, (3 * height) / Math.max(velocity, 0.5))));
}

const EDITABLE_FIELD = "input, textarea, select, [contenteditable='true']";

export function PhoneSheet({
  open,
  onClose,
  label,
  title,
  subtitle,
  testId,
  children,
  footer,
  tall = false,
  expandable = false,
  contentKey,
  closeLabel,
  keepMounted = false,
  head,
  flush = false,
  undimmed = false,
  pageLive = false,
  card,
  cardProps,
  locked = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Read by screen readers as the sheet's name. */
  label: string;
  /** The head's title. Not shown when `head` takes the head's place. */
  title?: ReactNode;
  subtitle?: ReactNode;
  testId?: string;
  children: ReactNode;
  /** Buttons pinned at the sheet's foot, under the scrolling body (Cancel, Save). */
  footer?: ReactNode;
  /** A form that needs the room: up to 88% of what can be seen, not 65%. */
  tall?: boolean;
  /** A browse panel: Survey's two heights, Standard and Full. */
  expandable?: boolean;
  /** Which panel it shows, for a sheet that holds several: a new one fades through. */
  contentKey?: string;
  /** The cross's name; "Close <label>" by default. */
  closeLabel?: string;
  /** Stays in the page while shut (hidden and inert), so its panels keep their state and listeners. */
  keepMounted?: boolean;
  /** The sheet's own row under the handle, in place of the title and the cross. */
  head?: ReactNode;
  /** The page behind keeps its full light, so a colour being picked shows true. */
  undimmed?: boolean;
  /** The page above it stays in use: no dim, no tap-to-close cover (Survey's History sheet). */
  pageLive?: boolean;
  /** The body has no padding and no scroll of its own: the panels in it scroll their lists. */
  flush?: boolean;
  /** One of Survey's drawers (vendor/survey-viewer phoneDrawers.css): its class
      goes on the sheet, and the children are its own title, rows and picker. */
  card?: string;
  cardProps?: Record<string, unknown>;
  /** The drawer is working on something: a swipe does nothing. */
  locked?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>(open ? "entering" : "closed");
  const [detent, setDetentState] = useState<Detent>("standard");
  const detentRef = useRef<Detent>("standard");
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  /** The speed of the flick that closed it, for the slide out. */
  const flingRef = useRef(0);
  /** It stands at Full on its own, for typing; it goes back when that ends. */
  const grewForTyping = useRef(false);
  const settleAnim = useRef<Animation | null>(null);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const setDetent = useCallback((next: Detent) => {
    detentRef.current = next;
    sheetRef.current?.setAttribute("data-detent", next);
    setDetentState(next);
  }, []);

  const phaseRef = useRef<Phase>(phase);
  /** Close was asked and the owner has not opened it again since. */
  const closeAsked = useRef(false);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  /** The owner's latest word: a sheet asked open counts as open before its first frame. */
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  const requestClose = useCallback((velocity = 0) => {
    // A sheet already sliding out is gone: a second Escape, Enter or tap
    // never closes it again (or closes what is under it). One just asked
    // open (a Back in the same moment) still closes.
    const gone = phaseRef.current === "closing" || (phaseRef.current === "closed" && !openRef.current);
    if (gone || closeAsked.current) return;
    // Until the owner's answer lands (it closes in the next render, or
    // refuses and stays open), a second ask in the same moment is the same ask.
    closeAsked.current = true;
    window.setTimeout(() => {
      closeAsked.current = false;
    }, 100);
    // What you were typing is saved before the sheet goes (Survey KAL-461).
    commitTypingIn(sheetRef.current);
    flingRef.current = velocity;
    closeRef.current();
  }, []);

  // open drives the phase; the sheet stays mounted while it slides out.
  useEffect(() => {
    // Opened (again): a close may be asked anew.
    if (open) closeAsked.current = false;
    queueMicrotask(() => {
      setPhase((current) => {
        if (open) return current === "open" || current === "entering" ? current : "entering";
        return current === "closed" ? current : "closing";
      });
    });
  }, [open]);

  const mounted = phase !== "closed";

  // Enter: parked off the bottom edge for one frame, then one slide up. A
  // sheet opened again while it was still sliding out rises from where it
  // is, never from the bottom edge.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (phase !== "entering" || !sheet) return;
    const reduced = prefersReducedMotion();
    const from = sheet.style.transform ? currentTranslateY(sheet) : null;
    settleAnim.current?.cancel();
    sheet.style.transition = "none";
    sheet.style.transform = reduced ? "translateY(0)" : from === null ? "translateY(100%)" : `translateY(${from}px)`;
    if (reduced) {
      queueMicrotask(() => setPhase("open"));
      return;
    }
    void sheet.offsetHeight;
    sheet.style.transition = `transform ${SHEET_OPEN_MS}ms ${SHEET_EASE}`;
    sheet.style.transform = "translateY(0)";
    const timer = window.setTimeout(() => setPhase("open"), SHEET_OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Exit: from wherever it is (a drag may have moved it), one slide down,
  // then unmount. A flick's close carries its speed.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (phase !== "closing") return;
    const reduced = prefersReducedMotion() || !sheet;
    let ms = SHEET_CLOSE_MS;
    if (sheet) {
      settleAnim.current?.cancel();
      const velocity = flingRef.current;
      flingRef.current = 0;
      let ease = SHEET_EASE;
      if (velocity > 0 && sheet.offsetHeight > 0) {
        ms = flingMs(sheet.offsetHeight, velocity);
        ease = FLING_EASE;
      }
      sheet.style.transition = reduced ? "none" : `transform ${ms}ms ${ease}`;
      sheet.style.transform = "translateY(100%)";
    }
    const timer = window.setTimeout(() => {
      setPhase("closed");
      grewForTyping.current = false;
      setDetent("standard");
    }, reduced ? 0 : ms + 30);
    return () => window.clearTimeout(timer);
  }, [phase, setDetent]);

  // A sheet kept in the page while shut drops the slide's leftovers once it
  // is hidden, so the next open starts from the bottom edge as a new one.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (phase !== "closed" || !sheet) return;
    settleAnim.current?.cancel();
    settleAnim.current = null;
    sheet.style.transition = "";
    sheet.style.transform = "";
  }, [phase]);

  // Modal focus: in on open (first button, never a field), back on close.
  // Back only while focus is still in the sheet or fell to the page: a press
  // that opened another panel while this one slid away (the dock's
  // workspace button) keeps its focus where it went. A layout effect, so the
  // hand-back runs in the same commit that takes the sheet away: focus never
  // sits on the page in between.
  useLayoutEffect(() => {
    if (!mounted) return;
    const before = document.activeElement as HTMLElement | null;
    const sheetNode = sheetRef.current;
    const timer = window.setTimeout(() => {
      const sheet = sheetRef.current;
      if (!sheet || sheet.contains(document.activeElement)) return;
      // One you can see: the hub keeps its other panels in the page, hidden,
      // and a hidden button takes no focus (History opened with none).
      const first = tabStops(sheet).find((stop) => stop.tagName === "BUTTON");
      first?.focus({ preventScroll: true });
      if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (!before || before === document.body || !before.isConnected) return;
      if (!focusStayedWithSheet(sheetNode)) return;
      before.focus({ preventScroll: true });
    };
  }, [mounted]);

  // Taken away without its own close (its owner unmounted it): the typing
  // still ends first, while the field is in the page.
  useLayoutEffect(() => {
    const sheet = sheetRef;
    return () => void commitTypingIn(sheet.current);
  }, []);

  useBackLayer(open, () => requestClose());
  // One layer of the dismiss stack (R5): a popover left open under the
  // sheet never takes the sheet's Escape; the sheet keeps its own handler.
  useEffect(() => {
    if (!mounted || pageLive) return undefined;
    return registerModalLayer({
      contains: (target) => Boolean(sheetRef.current?.contains(target)),
    });
  }, [mounted, pageLive]);

  /**
   * Moves the sheet to `target` height, gliding its top edge from where it
   * is drawn now (`from`, px of translate in the current layout) on the
   * spring. Growing, the new box is laid out at once and slides up into it;
   * shrinking, the tall box slides down and the short one takes its place on
   * the last frame, so the foot never lifts off the bottom.
   */
  const goTo = useCallback(
    (target: Detent, from: number, velocity: number) => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const reduced = prefersReducedMotion();
      settleAnim.current?.cancel();
      const layout = detentRef.current;
      if (!expandable || target === layout) {
        settleAnim.current = springTo(sheet, from, 0, velocity, { reduced });
        return;
      }
      if (target === "full") {
        const before = sheet.offsetHeight;
        setDetent("full");
        const delta = sheet.offsetHeight - before;
        settleAnim.current = springTo(sheet, from + delta, 0, velocity, { reduced });
        return;
      }
      settleDown(sheet, from, velocity);
    },
    // settleDown only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expandable, setDetent],
  );

  /** From Full, the tall box slides down to Standard's top; then Standard takes its place. */
  function settleDown(sheet: HTMLDivElement, from: number, velocity: number) {
    const reduced = prefersReducedMotion();
    const full = sheet.offsetHeight;
    sheet.setAttribute("data-detent", "standard");
    const delta = full - sheet.offsetHeight;
    sheet.setAttribute("data-detent", "full");
    const land = () => {
      if (detentRef.current !== "full") return;
      setDetent("standard");
      sheet.style.transform = "translateY(0)";
    };
    if (reduced) {
      land();
      return;
    }
    settleAnim.current = springTo(sheet, from, delta, velocity, { onDone: land });
  }

  // Typing grows a browse sheet to Full (the keyboard must never cover what
  // you type into); when the typing ends it goes back, unless you moved it.
  // Every sheet keeps the field it types in above the keyboard.
  useEffect(() => {
    if (!mounted) return;
    const sheet = sheetRef.current;
    const body = bodyRef.current ?? sheet?.querySelector<HTMLElement>(".mobile-pdf-text-defaults__scroll");
    if (!body || !sheet) return;
    let field: HTMLElement | null = null;
    const reveal = () => {
      if (!field || !body.contains(field)) return;
      revealInScroller(body, field);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      field = target?.matches?.(EDITABLE_FIELD) ? target : null;
      if (!field) return;
      if (expandable && detentRef.current === "standard") {
        grewForTyping.current = true;
        goTo("full", 0, 0);
      }
      window.requestAnimationFrame(reveal);
    };
    const onFocusOut = () => {
      field = null;
      if (!grewForTyping.current) return;
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active && sheet.contains(active) && active.matches(EDITABLE_FIELD)) return;
        if (!grewForTyping.current || !sheet.isConnected) return;
        grewForTyping.current = false;
        if (detentRef.current === "full") goTo("standard", 0, 0);
      }, 0);
    };
    const viewport = window.visualViewport;
    body.addEventListener("focusin", onFocusIn);
    body.addEventListener("focusout", onFocusOut);
    // The keyboard rises after the focus: look again once the visible area
    // has shrunk.
    viewport?.addEventListener("resize", reveal);
    return () => {
      body.removeEventListener("focusin", onFocusIn);
      body.removeEventListener("focusout", onFocusOut);
      viewport?.removeEventListener("resize", reveal);
    };
  }, [mounted, expandable, goTo]);

  // A new panel in the same sheet: it stays where it is and the content
  // fades through (Survey's PANEL TO PANEL).
  const keyRef = useRef(contentKey);
  useLayoutEffect(() => {
    if (keyRef.current === contentKey) return;
    keyRef.current = contentKey;
    const body = bodyRef.current;
    if (!body || phase !== "open" || prefersReducedMotion() || typeof body.animate !== "function") return;
    body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHEET_SWAP_MS, easing: "ease-out" });
  }, [contentKey, phase]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      requestClose();
      return;
    }
    if (event.key !== "Tab" || pageLive) return;
    const sheet = sheetRef.current;
    const stops = tabStops(sheet);
    if (!sheet || stops.length === 0) {
      event.preventDefault();
      return;
    }
    const at = document.activeElement;
    const first = stops[0]!;
    const last = stops[stops.length - 1]!;
    const inside = !!at && sheet.contains(at) && at !== sheet;
    if (event.shiftKey ? !inside || at === first : !inside || at === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };

  // ------------------------------------------------------------ the drag
  // One record for a drag, from a finger anywhere on the sheet or a mouse on
  // the handle. `base` is the translate the sheet stood at when it began (a
  // Standard sheet laid out at Full for the drag stands pushed down by
  // `standardTop`, its Standard top in the Full layout).
  const drag = useRef<{
    startY: number;
    base: number;
    start: Detent;
    standardTop: number;
    dy: number;
    samples: Array<{ t: number; y: number }>;
  } | null>(null);

  const beginDrag = useCallback(
    (y: number) => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      settleAnim.current?.cancel();
      const drawn = currentTranslateY(sheet) ?? 0;
      let base = drawn;
      let standardTop = 0;
      const start = detentRef.current;
      if (expandable && start === "standard") {
        // Laid out at Full for the drag and pushed down to where it stands,
        // so a pull up only shows more of it.
        const before = sheet.offsetHeight;
        setDetent("full");
        standardTop = sheet.offsetHeight - before;
        base = drawn + standardTop;
      } else if (expandable) {
        const full = sheet.offsetHeight;
        sheet.setAttribute("data-detent", "standard");
        standardTop = full - sheet.offsetHeight;
        sheet.setAttribute("data-detent", "full");
      }
      grewForTyping.current = false;
      sheet.style.transition = "none";
      sheet.style.transform = `translateY(${base}px)`;
      drag.current = { startY: y, base, start, standardTop, dy: 0, samples: [{ t: now(), y }] };
    },
    [expandable, setDetent],
  );

  const moveDrag = useCallback((y: number) => {
    const state = drag.current;
    const sheet = sheetRef.current;
    if (!state || !sheet) return;
    const raw = y - state.startY;
    let next = state.base + raw;
    // Above its tallest height it gives a little, as a sheet at its height.
    if (next < 0) next = next / 4;
    state.dy = raw;
    state.samples.push({ t: now(), y });
    if (state.samples.length > 8) state.samples.shift();
    sheet.style.transform = `translateY(${next}px)`;
  }, []);

  const endDrag = useCallback(
    (y: number, cancelled: boolean) => {
      const state = drag.current;
      const sheet = sheetRef.current;
      drag.current = null;
      if (!state || !sheet) return;
      const at = now();
      const recent = state.samples.filter((sample) => at - sample.t <= SHEET_VELOCITY_STALE_MS);
      const firstSample = recent[0] ?? state.samples[0]!;
      const elapsed = at - firstSample.t;
      const vy = elapsed > 0 ? (y - firstSample.y) / elapsed : 0;
      const top = currentTranslateY(sheet) ?? state.base + state.dy;
      const reduced = prefersReducedMotion();
      if (!expandable) {
        if (!cancelled && releaseOutcome(state.dy, vy) === "close") {
          requestClose(Math.max(vy, 0));
          return;
        }
        settleAnim.current = springTo(sheet, top, 0, cancelled ? 0 : vy, { reduced });
        return;
      }
      const choice = cancelled
        ? state.start
        : chooseRelease({ expandable, start: state.start, top, topStandard: state.standardTop, topFull: 0, vy });
      if (choice === "close") {
        requestClose(Math.max(vy, 0));
        return;
      }
      // The layout is Full for the drag: settle in it, and land on Standard
      // on the last frame.
      if (choice === "full") {
        setDetent("full");
        settleAnim.current = springTo(sheet, top, 0, cancelled ? 0 : vy, { reduced });
        return;
      }
      settleDown(sheet, top, cancelled ? 0 : vy);
    },
    // settleDown only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expandable, requestClose, setDetent],
  );

  // A mouse or a pen drags the handle or the head (a finger drags anywhere,
  // below).
  const pointer = useRef<{ id: number; startY: number; moving: boolean } | null>(null);
  const onGrabDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch" || phase !== "open" || locked || event.button > 0) return;
    if (event.target instanceof Element && event.target.closest("button, input, select, textarea, a")) return;
    pointer.current = { id: event.pointerId, startY: event.clientY, moving: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onGrabMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = pointer.current;
    if (!state || state.id !== event.pointerId) return;
    if (!state.moving) {
      if (Math.abs(event.clientY - state.startY) < 6) return;
      state.moving = true;
      beginDrag(state.startY);
    }
    moveDrag(event.clientY);
  };
  const onGrabEnd = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const state = pointer.current;
    if (!state || state.id !== event.pointerId) return;
    pointer.current = null;
    if (!state.moving) return;
    endDrag(event.clientY, cancelled);
  };

  // A finger anywhere on the sheet (Survey's SWIPE DOWN ANYWHERE), read off
  // native listeners so a move the sheet owns can be kept from scrolling.
  const live = useRef({ phase, expandable, locked });
  useEffect(() => {
    live.current = { phase, expandable, locked };
  });
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!mounted || !sheet) return;
    let mode: "pending" | "drag" | "scroll" | "ignore" | null = null;
    let x0 = 0;
    let y0 = 0;
    let lastY = 0;
    let scrollers: HTMLElement[] = [];
    const atTop = () => scrollers.every((el) => el.scrollTop <= 0);
    const onTouchStart = (event: TouchEvent) => {
      mode = null;
      if (live.current.phase !== "open" || live.current.locked || event.touches.length !== 1) return;
      const target = event.target as Element | null;
      if (isForeignGesture(target, sheet, sheet.querySelector(".phone-sheet__handle"))) return;
      const touch = event.touches[0]!;
      mode = "pending";
      x0 = touch.clientX;
      y0 = touch.clientY;
      lastY = y0;
      scrollers = scrollersBetween(target, sheet);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!mode || mode === "ignore") return;
      const touch = event.touches[0];
      if (!touch) return;
      const y = touch.clientY;
      if (mode === "pending") {
        const dx = touch.clientX - x0;
        const dy = y - y0;
        if (Math.abs(dx) < SHEET_SLOP_PX && Math.abs(dy) < SHEET_SLOP_PX) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          mode = "ignore";
          return;
        }
        if (dy > 0) mode = atTop() ? "drag" : "scroll";
        // Up: a list scrolls; outside one, a browse sheet lifts toward Full.
        else mode = scrollers.length === 0 && live.current.expandable ? "drag" : "scroll";
        if (mode === "drag") beginDrag(y);
      } else if (mode === "scroll" && y > lastY && atTop()) {
        // The list reached its top while the finger keeps pulling: the
        // sheet takes over from here.
        mode = "drag";
        beginDrag(y);
      }
      lastY = y;
      if (mode !== "drag") return;
      if (event.cancelable) event.preventDefault();
      moveDrag(y);
    };
    const onTouchEnd = (event: TouchEvent) => {
      const wasDrag = mode === "drag";
      mode = null;
      if (!wasDrag) return;
      swallowNextClick(sheet.ownerDocument);
      endDrag(event.changedTouches[0]?.clientY ?? lastY, event.type === "touchcancel");
    };
    sheet.addEventListener("touchstart", onTouchStart, { passive: true });
    sheet.addEventListener("touchmove", onTouchMove, { passive: false });
    sheet.addEventListener("touchend", onTouchEnd);
    sheet.addEventListener("touchcancel", onTouchEnd);
    return () => {
      sheet.removeEventListener("touchstart", onTouchStart);
      sheet.removeEventListener("touchmove", onTouchMove);
      sheet.removeEventListener("touchend", onTouchEnd);
      sheet.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [mounted, beginDrag, moveDrag, endDrag]);

  if (!mounted && !keepMounted) return null;

  const grabHandlers = {
    onPointerDown: onGrabDown,
    onPointerMove: onGrabMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => onGrabEnd(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => onGrabEnd(event, true),
  };

  return (
    <>
      {mounted && !pageLive ? (
        <div
          className="phone-sheet-backdrop"
          data-undimmed={undimmed ? "" : undefined}
          data-phase={phase}
          data-testid={testId ? `${testId}-backdrop` : undefined}
          aria-hidden="true"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => requestClose()}
        />
      ) : null}
      <div
        ref={sheetRef}
        // Shut but kept in the page: no dialog for the page's Escape and
        // key rules to find, and nothing in it can be reached.
        role={mounted ? "dialog" : undefined}
        aria-modal={mounted && !pageLive ? "true" : undefined}
        data-page-live={mounted && pageLive ? "" : undefined}
        aria-label={label}
        tabIndex={-1}
        hidden={!mounted || undefined}
        // Survey's own names (mobilePdfViewer.css): its shared panels take their
        // phone sizes from the first, and its pinned bar steps aside for a
        // sheet that has the first without the second.
        className={`phone-sheet mobile-pdf-sheet${card ? ` phone-sheet--card ${card}` : ""}${phase === "closing" || !mounted ? " is-collapsed" : ""}`}
        data-phase={phase}
        // Leaving, it takes no keys and no presses: nothing on it can be
        // pressed (Enter) or closed again (Escape) while it slides out.
        inert={phase === "closing" || !mounted || undefined}
        data-size={tall || card ? "tall" : undefined}
        data-detent={expandable ? detent : undefined}
        data-flush={flush ? "" : undefined}
        data-testid={testId}
        // Floating bars on the page keep clear of the open sheet.
        data-viewer-occluder={mounted ? "" : undefined}
        onKeyDown={onKeyDown}
        {...cardProps}
      >
        <div className="phone-sheet__handle" data-testid={testId ? `${testId}-handle` : undefined} {...grabHandlers} />
        {card ? (
          children
        ) : head ? (
          <div className="phone-sheet__head phone-sheet__head--own" {...grabHandlers}>
            {head}
          </div>
        ) : (
          <header className="phone-sheet__head" {...grabHandlers}>
            <div className="phone-sheet__titles">
              <h2 className="phone-sheet__title">{title}</h2>
              {subtitle ? <p className="phone-sheet__subtitle">{subtitle}</p> : null}
            </div>
            <button
              type="button"
              className="phone-sheet__close"
              aria-label={closeLabel ?? `Close ${label.toLowerCase()}`}
              onClick={() => requestClose()}
            >
              <CloseIcon size={18} />
            </button>
          </header>
        )}
        {card ? null : <div ref={bodyRef} className="phone-sheet__body">{children}</div>}
        {footer ? <div className="phone-sheet__foot">{footer}</div> : null}
      </div>
    </>
  );
}
