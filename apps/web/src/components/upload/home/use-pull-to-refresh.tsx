"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Spinner } from "@/components/spinner";

/** How far the finger travels for each pixel the spinner comes down. */
const PULL_RESISTANCE = 0.5;
/** The spinner's drop, in px, that starts a refresh when the finger lets go. */
export const PULL_TRIGGER = 56;
/** The furthest the spinner comes down. */
const PULL_MAX = 80;
/** The least time the spinner turns, so a fast answer still reads as done. */
const REFRESH_MIN_MS = 700;
/** Moves under this many px don't yet say up, down or sideways. */
const PULL_SLOP = 8;

/** top: where the list that was pulled starts, in px down the host. */
type PullState = { drop: number; refreshing: boolean; top: number };

/**
 * The spinner's drop for a finger that has pulled `dy` px down: half the
 * pull, never past PULL_MAX. Pure, for the tests.
 */
export function pullDrop(dy: number): number {
  return Math.max(0, Math.min(PULL_MAX, dy * PULL_RESISTANCE));
}

/** The nearest box between `node` and `host` that can scroll up and down
 * (a short list too: the spinner comes down from its top). */
function scrollerOf(node: Element | null, host: HTMLElement): HTMLElement | null {
  for (let el = node; el && el !== host; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY)) {
      return el as HTMLElement;
    }
  }
  return null;
}

/**
 * Pull to refresh on a phone, as Walkthru's native Home had it (RefreshControl)
 * and as an iPhone list does: with the list at its top, a finger dragged down
 * brings a spinner down after it; let go past PULL_TRIGGER and the list is
 * read again while the spinner turns. A sideways drag (a row's swipe
 * actions) or one on the bars never starts it.
 */
export function usePullToRefresh(
  hostRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onRefresh: () => void,
): PullState {
  const [state, setState] = useState<PullState>({ drop: 0, refreshing: false, top: 0 });
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);
  const busyRef = useRef(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!enabled || !host) return;
    let start: { x: number; y: number; scroller: HTMLElement | null; top: number } | null = null;
    let engaged = false;
    let drop = 0;
    let timer = 0;

    // The pulled list moves down with the spinner, as an iPhone list does,
    // drawn straight onto it so a pull redraws nothing else.
    let moved: HTMLElement | null = null;
    const moveList = (px: number, glide: boolean) => {
      if (!moved) return;
      moved.style.transition = glide ? "transform var(--motion-panel, 200ms) var(--ease-state)" : "none";
      moved.style.transform = px > 0 ? `translateY(${px}px)` : "";
    };
    const reset = () => {
      start = null;
      engaged = false;
      drop = 0;
    };
    const onStart = (event: TouchEvent) => {
      reset();
      if (busyRef.current || event.touches.length !== 1) return;
      moved = null;
      const target = event.target as Element | null;
      if (!target || target.closest("nav, [role='dialog'], [role='menu'], input, textarea")) return;
      const scroller = scrollerOf(target, host);
      if (scroller && scroller.scrollTop > 0) return;
      const touch = event.touches[0];
      const listTop = (scroller ?? target).getBoundingClientRect().top - host.getBoundingClientRect().top;
      start = { x: touch.clientX, y: touch.clientY, scroller, top: Math.max(0, listTop) };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!engaged) {
        if (Math.abs(dx) < PULL_SLOP && Math.abs(dy) < PULL_SLOP) return;
        if (dy <= 0 || Math.abs(dx) >= dy) {
          reset();
          return;
        }
        engaged = true;
        moved = start.scroller;
      }
      if (start.scroller && start.scroller.scrollTop > 0) {
        reset();
        moveList(0, true);
        setState((prev) => ({ ...prev, drop: 0, refreshing: false }));
        return;
      }
      drop = pullDrop(dy - PULL_SLOP);
      moveList(drop, false);
      setState({ drop, refreshing: false, top: start.top });
    };
    const onEnd = () => {
      if (!engaged) {
        reset();
        return;
      }
      const go = drop >= PULL_TRIGGER;
      reset();
      if (!go) {
        moveList(0, true);
        setState((prev) => ({ ...prev, drop: 0, refreshing: false }));
        return;
      }
      busyRef.current = true;
      moveList(PULL_TRIGGER, true);
      setState((prev) => ({ ...prev, drop: PULL_TRIGGER, refreshing: true }));
      refreshRef.current();
      timer = window.setTimeout(() => {
        busyRef.current = false;
        moveList(0, true);
        setState((prev) => ({ ...prev, drop: 0, refreshing: false }));
      }, REFRESH_MIN_MS);
    };

    host.addEventListener("touchstart", onStart, { passive: true });
    host.addEventListener("touchmove", onMove, { passive: true });
    host.addEventListener("touchend", onEnd);
    host.addEventListener("touchcancel", onEnd);
    return () => {
      window.clearTimeout(timer);
      busyRef.current = false;
      moveList(0, false);
      host.removeEventListener("touchstart", onStart);
      host.removeEventListener("touchmove", onMove);
      host.removeEventListener("touchend", onEnd);
      host.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, hostRef]);

  return state;
}

/**
 * Pull to refresh for the box `hostRef` holds: a round chip that comes down
 * from the top of the pulled list after the finger, its ring turning with the
 * pull, then spinning while the list reloads; it glides back up when let go
 * (transform only). Its own state, so a pull redraws the chip, not the page.
 * Give the host `position: relative`.
 */
export function PullToRefresh({
  hostRef,
  enabled,
  onRefresh,
}: {
  hostRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onRefresh: () => void;
}) {
  const { drop, refreshing, top } = usePullToRefresh(hostRef, enabled, onRefresh);
  if (!enabled) return null;
  const shown = drop > 0 || refreshing;
  const ready = Math.min(1, drop / PULL_TRIGGER);
  return (
    <div
      aria-hidden={!refreshing}
      role={refreshing ? "status" : undefined}
      aria-label={refreshing ? "Refreshing" : undefined}
      data-testid="home-pull-refresh"
      data-refreshing={refreshing ? "" : undefined}
      className="pointer-events-none absolute left-1/2 z-20 grid size-8 place-items-center rounded-full border"
      style={{
        top: top - 40,
        background: "var(--bg-elev-2)",
        borderColor: "var(--rule)",
        boxShadow: "var(--shadow-popover)",
        opacity: shown ? Math.max(ready, refreshing ? 1 : 0.35) : 0,
        transform: `translate(-50%, ${drop}px)`,
        // Follows the finger with no lag; glides back up when let go.
        transition: drop > 0 && !refreshing ? "none" : "transform var(--motion-panel, 200ms) var(--ease-state), opacity var(--motion-panel, 200ms) var(--ease-state)",
      }}
    >
      <span style={{ display: "grid", transform: refreshing ? undefined : `rotate(${ready * 270}deg)` }}>
        <Spinner size={16} still={!refreshing} />
      </span>
    </div>
  );
}
