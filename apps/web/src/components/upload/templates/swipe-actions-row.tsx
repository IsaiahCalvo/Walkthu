"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/drag-motion";
import {
  SWIPE_ACTION_WIDTH,
  releaseVelocity,
  settleSwipe,
  swipeIntent,
  swipeOffset,
} from "./swipe-actions";

export type SwipeAction = {
  key: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  /** Set: the action can't run; a tap shows this reason instead. */
  reason?: string | null;
  run: () => void;
};

/** The one open row's close(), so opening another row shuts it. */
let closeOpenRow: (() => void) | null = null;

/**
 * A copy of Home's SwipeActionsRow (KAL-932, components/upload/home/), with
 * the same props, for Templates' rows (KAL-933) until Home's lands; then this
 * file and swipe-actions.ts go and Templates imports Home's.
 *
 * Slide a phone row left to act on it (KAL-932), Survey's SwipeActionsRow:
 *
 *   [ row ......................... ][ Share ][ Duplicate ][ Move ][ Delete ]
 *
 * The actions sit behind the row's right edge and show as it slides. Let go
 * past half of them and the row stays open; less and it shuts; a flick
 * decides either way. The row takes the gesture only after a clear sideways
 * move, so the list still scrolls (touch-action: pan-y). One row is open at a
 * time; a press elsewhere, a scroll or Escape shuts it, and a tap on the open
 * row only shuts it. Delete is the red block, the rest raised grey.
 */
export function SwipeActionsRow({
  actions,
  children,
  disabled = false,
  onExplain,
}: {
  actions: SwipeAction[];
  children: ReactNode;
  disabled?: boolean;
  onExplain?: (reason: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const openWidth = actions.length * SWIPE_ACTION_WIDTH;
  const gesture = useRef<{
    id: number;
    x0: number;
    y0: number;
    start: number;
    swiping: boolean;
    samples: Array<{ x: number; t: number }>;
  } | null>(null);
  const offset = useRef(0);
  // The click a browser sends after a swipe or a tap that shut the row:
  // until this time, a click on the row itself does nothing.
  const swallowUntil = useRef(0);

  const place = useCallback((x: number, animate: boolean) => {
    offset.current = x;
    const content = contentRef.current;
    if (!content) return;
    content.style.transition = animate && !prefersReducedMotion()
      ? "transform var(--motion-drag) var(--ease-out)"
      : "none";
    content.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
  }, []);

  const shut = useCallback(() => {
    place(0, true);
    setOpen(false);
    if (closeOpenRow === shutRef.current) closeOpenRow = null;
  }, [place]);
  const shutRef = useRef<() => void>(shut);
  useEffect(() => {
    shutRef.current = shut;
  });

  // An open row shuts on a press elsewhere, a scroll or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) shutRef.current();
    };
    const onScroll = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) shutRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") shutRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => () => {
    if (closeOpenRow === shutRef.current) closeOpenRow = null;
  }, []);

  if (disabled || actions.length === 0) return <>{children}</>;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // A drag handle inside the row ([data-no-swipe]) keeps its own gesture.
    if (event.button !== 0 || (event.target as HTMLElement).closest("[data-swipe-action], [data-no-swipe]")) return;
    gesture.current = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      start: offset.current,
      swiping: false,
      samples: [{ x: event.clientX, t: event.timeStamp }],
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x0;
    if (!g.swiping) {
      const intent = swipeIntent(dx, event.clientY - g.y0);
      if (intent === "scroll") {
        gesture.current = null;
        return;
      }
      if (intent !== "swipe") return;
      g.swiping = true;
      setMoving(true);
      if (closeOpenRow && closeOpenRow !== shutRef.current) closeOpenRow();
      rootRef.current?.setPointerCapture?.(event.pointerId);
    }
    g.samples.push({ x: event.clientX, t: event.timeStamp });
    if (g.samples.length > 8) g.samples.shift();
    place(swipeOffset(g.start, dx, openWidth, rootRef.current?.offsetWidth || 360), false);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    if (!g.swiping) {
      // A tap on an open row only shuts it.
      if (open) {
        swallowUntil.current = Date.now() + 400;
        shut();
      }
      return;
    }
    swallowUntil.current = Date.now() + 400;
    const result = event.type === "pointercancel"
      ? "shut"
      : settleSwipe(offset.current, releaseVelocity(g.samples), openWidth);
    if (result === "open") {
      place(-openWidth, true);
      setOpen(true);
      closeOpenRow = shutRef.current;
    } else {
      shut();
    }
    setMoving(false);
  };

  const revealed = open || moving;
  return (
    <div
      ref={rootRef}
      data-swipe-row=""
      data-swipe-open={open ? "true" : undefined}
      className="relative overflow-hidden [touch-action:pan-y]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest("[data-swipe-action]")) return;
        if (Date.now() > swallowUntil.current) return;
        swallowUntil.current = 0;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {revealed ? (
        <div className="absolute inset-y-0 right-0 flex" style={{ width: openWidth }} data-testid="swipe-actions">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              data-swipe-action={action.key}
              data-plain-states=""
              aria-disabled={action.reason ? true : undefined}
              aria-label={action.label}
              onClick={(event) => {
                event.stopPropagation();
                shut();
                if (action.reason) onExplain?.(action.reason);
                else action.run();
              }}
              className={`flex h-full flex-col items-center justify-center gap-1 text-[12px] font-medium [&_svg]:h-[18px] [&_svg]:w-[18px] ${
                action.danger
                  ? "bg-[var(--danger-fill)] text-[var(--on-destructive)]"
                  : "bg-[var(--bg-elev-3)] text-[var(--ink)]"
              } ${action.reason ? "opacity-50" : ""}`}
              style={{ width: SWIPE_ACTION_WIDTH }}
            >
              {action.icon}
              <span aria-hidden="true">{action.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div
        ref={contentRef}
        className="relative"
        // The row's own fill is see-through at rest; while it slides it
        // covers the actions behind it.
        style={revealed ? { background: "var(--paper)" } : undefined}
      >
        {children}
      </div>
    </div>
  );
}
