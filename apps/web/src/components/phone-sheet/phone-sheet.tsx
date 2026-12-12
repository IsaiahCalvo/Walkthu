"use client";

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
import { tabStops } from "@/lib/menu-keyboard";
import { EASE_OUT, MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import "./phone-sheet.css";

/**
 * The phone's bottom sheet, after Survey's (src/mobile/useMobileSheetMotion.js
 * and useSheetFocus.js): one motion source for the whole arc.
 *
 *  - It rises from the bottom edge and slides back down before it goes, on the
 *    suite's panel time (SUITE-RULES Motion), with transform only.
 *  - A grab handle sits on top. Drag the handle or the head and the sheet's
 *    top edge stays under the finger; let go past SHEET_DISMISS_DY, or flick
 *    down faster than SHEET_DISMISS_VY, and it closes; otherwise it settles
 *    back on the drag time.
 *  - A dimmed backdrop stands behind it: a tap there closes it.
 *  - It is modal: focus moves to its first button (never a field, which would
 *    throw up the keyboard), Tab stays inside, Escape closes it, and focus
 *    goes back to what had it.
 *  - The back gesture closes it before it leaves the page (lib/back-layer.ts).
 *  - It keeps clear of the home bar and the notch on its own (per element,
 *    never doubled by an ancestor's padding).
 */

/** px of downward travel that closes the sheet on release (Survey's number). */
export const SHEET_DISMISS_DY = 82;
/** px/ms: a downward flick at least this fast closes it (Survey's number). */
export const SHEET_DISMISS_VY = 0.65;
/** A finger must move this far before the sheet follows it. */
const SHEET_SLOP_PX = 6;
/** Samples older than this don't count toward a flick's speed. */
const VELOCITY_WINDOW_MS = 90;

/** What a release does, from how far and how fast the sheet was pulled down. */
export function releaseOutcome(dy: number, vy: number): "close" | "settle" {
  if (vy >= SHEET_DISMISS_VY) return "close";
  if (vy <= -SHEET_DISMISS_VY) return "settle";
  return dy >= SHEET_DISMISS_DY ? "close" : "settle";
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

/** How far down the sheet is drawn right now (mid-slide included), in px,
 * or null when that can't be read. */
export function currentTranslateY(element: HTMLElement): number | null {
  const value = getComputedStyle(element).transform;
  if (!value || value === "none") return 0;
  const matrix = value.match(/^matrix\(([^)]+)\)$/);
  if (matrix) {
    const ty = Number(matrix[1]!.split(",")[5]);
    return Number.isFinite(ty) ? ty : null;
  }
  const matrix3d = value.match(/^matrix3d\(([^)]+)\)$/);
  if (matrix3d) {
    const ty = Number(matrix3d[1]!.split(",")[13]);
    return Number.isFinite(ty) ? ty : null;
  }
  const px = value.match(/^translateY\((-?[\d.]+)px\)$/);
  return px ? Number(px[1]) : null;
}

/** The drag's clock: one source for every sample (an event's own timeStamp
 * can't be set in tests and differs in origin between browsers). */
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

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
  closeLabel,
}: {
  open: boolean;
  onClose: () => void;
  /** Read by screen readers as the sheet's name. */
  label: string;
  title: ReactNode;
  subtitle?: ReactNode;
  testId?: string;
  children: ReactNode;
  /** Buttons pinned at the sheet's foot, under the scrolling body (Cancel, Save). */
  footer?: ReactNode;
  /** A form that needs the room: up to 88% of what can be seen, not 65%. */
  tall?: boolean;
  /** The cross's name; "Close <label>" by default. */
  closeLabel?: string;
}) {
  const [phase, setPhase] = useState<Phase>(open ? "entering" : "closed");
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const requestClose = useCallback(() => closeRef.current(), []);

  // open drives the phase; the sheet stays mounted while it slides out.
  useEffect(() => {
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
    sheet.style.transition = "none";
    sheet.style.transform = reduced ? "translateY(0)" : from === null ? "translateY(100%)" : `translateY(${from}px)`;
    if (reduced) {
      queueMicrotask(() => setPhase("open"));
      return;
    }
    void sheet.offsetHeight;
    sheet.style.transition = `transform ${MOTION_MS.panel}ms ${EASE_OUT}`;
    sheet.style.transform = "translateY(0)";
    const timer = window.setTimeout(() => setPhase("open"), MOTION_MS.panel);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Exit: from wherever it is (a drag may have moved it), one slide down,
  // then unmount.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (phase !== "closing") return;
    const reduced = prefersReducedMotion() || !sheet;
    if (sheet) {
      sheet.style.transition = reduced ? "none" : `transform ${MOTION_MS.panel}ms ${EASE_OUT}`;
      sheet.style.transform = "translateY(100%)";
    }
    const timer = window.setTimeout(() => setPhase("closed"), reduced ? 0 : MOTION_MS.panel + 30);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Modal focus: in on open (first button, never a field), back on close.
  useEffect(() => {
    if (!mounted) return;
    const before = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const sheet = sheetRef.current;
      if (!sheet || sheet.contains(document.activeElement)) return;
      const first = sheet.querySelector<HTMLElement>("button:not(:disabled)") ?? sheet;
      first.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [mounted]);

  useBackLayer(open, requestClose);

  // A field that takes focus stays in sight above the keyboard: the sheet
  // stands on the keyboard (phone-sheet.css), and its body scrolls the field
  // into view, itself only, never the page behind it.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!mounted) return;
    const body = bodyRef.current;
    if (!body) return;
    let field: HTMLElement | null = null;
    const reveal = () => {
      if (!field || !body.contains(field)) return;
      revealInScroller(body, field);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      field = target?.matches?.("input, textarea, select, [contenteditable='true']") ? target : null;
      if (field) window.requestAnimationFrame(reveal);
    };
    const onFocusOut = () => {
      field = null;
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
  }, [mounted]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      requestClose();
      return;
    }
    if (event.key !== "Tab") return;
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

  // Drag from the handle or the head: the top edge follows the finger.
  const drag = useRef<{
    id: number;
    startY: number;
    dy: number;
    moving: boolean;
    samples: Array<{ t: number; y: number }>;
  } | null>(null);

  const onGrabDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (phase !== "open" || event.button > 0) return;
    if (event.target instanceof Element && event.target.closest("button, input, select, textarea, a")) return;
    drag.current = { id: event.pointerId, startY: event.clientY, dy: 0, moving: false, samples: [{ t: now(), y: event.clientY }] };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onGrabMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    const sheet = sheetRef.current;
    if (!state || state.id !== event.pointerId || !sheet) return;
    const raw = event.clientY - state.startY;
    if (!state.moving && Math.abs(raw) < SHEET_SLOP_PX) return;
    state.moving = true;
    // Down follows the finger; up gives a little, as a sheet at its height.
    state.dy = raw >= 0 ? raw : raw / 4;
    state.samples.push({ t: now(), y: event.clientY });
    if (state.samples.length > 8) state.samples.shift();
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${state.dy}px)`;
  };

  const endGrab = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const state = drag.current;
    const sheet = sheetRef.current;
    if (!state || state.id !== event.pointerId) return;
    drag.current = null;
    if (!state.moving || !sheet) return;
    const at = now();
    const recent = state.samples.filter((sample) => at - sample.t <= VELOCITY_WINDOW_MS);
    const firstSample = recent[0] ?? state.samples[0]!;
    const elapsed = at - firstSample.t;
    const vy = elapsed > 0 ? (event.clientY - firstSample.y) / elapsed : 0;
    if (!cancelled && releaseOutcome(state.dy, vy) === "close") {
      requestClose();
      return;
    }
    sheet.style.transition = prefersReducedMotion() ? "none" : `transform ${MOTION_MS.drag}ms ${EASE_OUT}`;
    sheet.style.transform = "translateY(0)";
  };

  if (!mounted) return null;

  const grabHandlers = {
    onPointerDown: onGrabDown,
    onPointerMove: onGrabMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => endGrab(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => endGrab(event, true),
  };

  return (
    <>
      <div
        className="phone-sheet-backdrop"
        data-phase={phase}
        data-testid={testId ? `${testId}-backdrop` : undefined}
        aria-hidden="true"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={requestClose}
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="phone-sheet"
        data-phase={phase}
        data-size={tall ? "tall" : undefined}
        data-testid={testId}
        // Floating bars on the page keep clear of the open sheet.
        data-viewer-occluder=""
        onKeyDown={onKeyDown}
      >
        <div className="phone-sheet__handle" data-testid={testId ? `${testId}-handle` : undefined} {...grabHandlers} />
        <header className="phone-sheet__head" {...grabHandlers}>
          <div className="phone-sheet__titles">
            <h2 className="phone-sheet__title">{title}</h2>
            {subtitle ? <p className="phone-sheet__subtitle">{subtitle}</p> : null}
          </div>
          <button type="button" className="phone-sheet__close" aria-label={closeLabel ?? `Close ${label.toLowerCase()}`} onClick={requestClose}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div ref={bodyRef} className="phone-sheet__body">{children}</div>
        {footer ? <div className="phone-sheet__foot">{footer}</div> : null}
      </div>
    </>
  );
}
