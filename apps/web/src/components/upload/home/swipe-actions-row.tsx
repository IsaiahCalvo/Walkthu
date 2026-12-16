"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import {
  SWIPE_ACTION_WIDTH,
  SWIPE_FULL_HYSTERESIS,
  canFullSwipe,
  fullSwipeThreshold,
  releaseVelocity,
  settleSwipe,
  splitSwipeSides,
  swipeIntent,
  swipeOffset,
  swipeSide,
  type SwipeSideName,
} from "./swipe-actions";

export type SwipeAction = {
  key: string;
  /** The short word under the icon ("Move"). */
  label: string;
  /** The full phrase it is read as, when longer ("Move to project…"). */
  title?: string;
  icon: ReactNode;
  danger?: boolean;
  /** Set: the action can't run; a tap shows this reason instead. */
  reason?: string | null;
  run: () => void;
};

/** The one open row's close(), so opening another row shuts it. */
let closeOpenRow: (() => void) | null = null;

/** Survey's no-bounce springs: 0.26s to open or shut, 0.4s to slide away. */
const SNAPPY = "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)";
const SMOOTH = "transform 400ms cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Slide a phone row to act on it (KAL-932), Survey's SwipeActionsRow
 * (KAL-907 round 5, one action per side):
 *
 *   slide left:   [ row content ......... ][  Delete  ]
 *   slide right:  [  Share  ][ row content ......... ]
 *
 * Each action is a solid block behind the row's edge, 76px when the row
 * sits open. Let go past half of it and the row stays open; less and it
 * shuts. Keep going past 56% of the row and the block takes the whole strip:
 * let go and the action runs. A hard flick does the same. The row takes the
 * gesture only after a clear sideways move, so the list still scrolls
 * (touch-action: pan-y). One row is open at a time; a press elsewhere, a
 * scroll or Escape shuts it, and a tap on the open row only shuts it.
 * Delete is the danger block, the other a solid ink block.
 */
export function SwipeActionsRow({
  actions,
  children,
  disabled = false,
  onExplain,
  lead = null,
}: {
  actions: SwipeAction[];
  children: ReactNode;
  disabled?: boolean;
  onExplain?: (reason: string) => void;
  /** The action that slides in from the left (Documents: Share). */
  lead?: string | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<SwipeSideName | null>(null);
  const [moving, setMoving] = useState(false);
  const { leading, trailing } = splitSwipeSides(actions, lead);
  const gesture = useRef<{
    id: number;
    x0: number;
    y0: number;
    start: number;
    swiping: boolean;
    armed: boolean;
    samples: Array<{ x: number; t: number }>;
  } | null>(null);
  const offset = useRef(0);
  // The click a browser sends after a swipe or a tap that shut the row:
  // until this time, a click on the row itself does nothing.
  const swallowUntil = useRef(0);

  const place = useCallback((x: number, transition: string | null) => {
    offset.current = x;
    const root = rootRef.current;
    const content = contentRef.current;
    if (!content || !root) return;
    content.style.transition = transition && !prefersReducedMotion() ? transition : "none";
    content.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
    const side = swipeSide(x);
    if (side) root.setAttribute("data-swipe-side", side);
  }, []);

  const shut = useCallback(() => {
    place(0, SNAPPY);
    setOpen(null);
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

  if (disabled || (leading.length === 0 && trailing.length === 0)) return <>{children}</>;

  const runAction = (action: SwipeAction) => {
    if (action.reason) onExplain?.(action.reason);
    else action.run();
  };

  const rowWidth = () => rootRef.current?.offsetWidth || 360;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // A drag handle inside the row ([data-no-swipe]) keeps its own gesture.
    if (event.button !== 0 || (event.target as HTMLElement).closest("[data-swipe-action], [data-no-swipe]")) return;
    gesture.current = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      start: offset.current,
      swiping: false,
      armed: false,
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
    const raw = g.start + dx;
    const width = rowWidth();
    const x = swipeOffset(raw, { leading, trailing, rowWidth: width });
    const side = swipeSide(x);
    const sideActions = side === "leading" ? leading : trailing;
    if (side && canFullSwipe(sideActions)) {
      const line = fullSwipeThreshold(sideActions.length, width);
      const travel = Math.abs(x);
      g.armed = g.armed ? travel > line - SWIPE_FULL_HYSTERESIS : travel >= line;
    } else {
      g.armed = false;
    }
    rootRef.current?.toggleAttribute("data-swipe-armed", g.armed);
    place(x, null);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    rootRef.current?.removeAttribute("data-swipe-armed");
    if (!g.swiping) {
      // A tap on an open row only shuts it.
      if (open) {
        swallowUntil.current = Date.now() + 400;
        shut();
      }
      return;
    }
    swallowUntil.current = Date.now() + 400;
    const x = offset.current;
    const side = swipeSide(x);
    const sideActions = side === "leading" ? leading : side === "trailing" ? trailing : [];
    const width = rowWidth();
    const result = event.type === "pointercancel" || !side
      ? "close"
      : settleSwipe({
          offset: x,
          velocity: releaseVelocity(g.samples),
          count: sideActions.length,
          rowWidth: width,
          full: canFullSwipe(sideActions),
          armed: g.armed,
        });
    setMoving(false);
    if (result === "full" && side) {
      // The row slides away, then comes back shut as the action runs (a
      // Delete that keeps the row, or Share's dialog, leaves it in place).
      place(Math.sign(x) * width, SMOOTH);
      const action = sideActions[sideActions.length - 1];
      window.setTimeout(() => {
        place(0, null);
        setOpen(null);
        runAction(action);
      }, prefersReducedMotion() ? 0 : 260);
      return;
    }
    if (result === "open" && side) {
      place(Math.sign(x) * sideActions.length * SWIPE_ACTION_WIDTH, SNAPPY);
      setOpen(side);
      closeOpenRow = shutRef.current;
    } else {
      shut();
    }
  };

  const revealed = Boolean(open) || moving;
  const layer = (side: SwipeSideName, action: SwipeAction) => (
    <button
      key={`${side}:${action.key}`}
      type="button"
      data-swipe-action={action.key}
      data-side={side}
      data-plain-states=""
      aria-disabled={action.reason ? true : undefined}
      aria-label={action.title ?? action.label}
      onClick={(event) => {
        event.stopPropagation();
        shut();
        runAction(action);
      }}
      className={`swipe-row__layer ${action.danger ? "is-danger" : ""} ${action.reason ? "opacity-50" : ""}`}
    >
      <span className="swipe-row__glyph" aria-hidden="true">
        <span className="swipe-row__icon">{action.icon}</span>
        <span className="swipe-row__label">{action.label}</span>
      </span>
    </button>
  );
  return (
    <div
      ref={rootRef}
      data-swipe-row=""
      data-swipe-open={open ? "true" : undefined}
      data-swipe-revealed={revealed ? "" : undefined}
      className="swipe-row"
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
        <div className="contents" data-testid="swipe-actions">
          {leading.map((action) => layer("leading", action))}
          {trailing.map((action) => layer("trailing", action))}
        </div>
      ) : null}
      <div ref={contentRef} className="swipe-row__content">
        {children}
      </div>
    </div>
  );
}
