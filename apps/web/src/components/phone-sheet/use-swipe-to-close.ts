"use client";

import { useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import {
  SHEET_DISMISS_DY,
  SHEET_DISMISS_VY,
  SHEET_SLOP_PX,
  SHEET_VELOCITY_STALE_MS,
  isForeignGesture,
  scrollersBetween,
  springKeyframes,
  swallowNextClick,
} from "./sheet-motion";

/**
 * A panel that stays mounted (the left strip's Pages, Search…; the Node side
 * panel on a phone) lets go of a finger the way Survey's sheets do
 * (useMobileSheetMotion, "SWIPE DOWN ANYWHERE"), toward the edge it hides
 * behind: `left` for a panel out of the left strip, `down` for a bottom
 * sheet. A swipe that way that starts anywhere on the panel follows the
 * finger; let go past SHEET_DISMISS_DY, or flick faster than
 * SHEET_DISMISS_VY, and it closes; otherwise it springs back from the
 * finger's own speed. A list that can still scroll that way scrolls first
 * (and hands over once it reaches its end); moves across, grips, sliders
 * and the field you type in are left alone.
 *
 * The finger writes the panel's inline `translate`; letting go hands the
 * panel back to its own slide, which carries on from where the finger left
 * it.
 */
export type SwipeEdge = "left" | "down";

/** What a release does, from the travel and speed toward the edge (both positive toward it). */
export function decideSwipeRelease(toward: number, speed: number): "close" | "settle" {
  if (speed >= SHEET_DISMISS_VY) return "close";
  if (speed <= -SHEET_DISMISS_VY) return "settle";
  return toward >= SHEET_DISMISS_DY ? "close" : "settle";
}

/** The left strip's panel: travel and speed are negative toward the strip. */
export function decideSideRelease(dx: number, vx: number): "close" | "settle" {
  return decideSwipeRelease(-dx, -vx);
}

export function useSwipeToClose(
  panelRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onClose: () => void,
  edge: SwipeEdge = "left",
) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const panel = panelRef.current;
    if (!enabled || !panel) return;
    // "Along" is the axis the panel hides on, signed toward its edge.
    const down = edge === "down";
    const along = (touch: Touch) => (down ? touch.clientY : -touch.clientX);
    const across = (touch: Touch) => (down ? touch.clientX : touch.clientY);
    const write = (v: number) => (down ? `0px ${v}px` : `${-v}px 0px`);
    let mode: "pending" | "drag" | "scroll" | "ignore" | null = null;
    let a0 = 0;
    let c0 = 0;
    let anchor = 0;
    let lastA = 0;
    let samples: Array<{ t: number; a: number }> = [];
    let scrollers: HTMLElement[] = [];
    let settle: Animation | null = null;
    const now = () => performance.now();
    // Can a list under the finger still scroll toward the edge? Then it
    // scrolls first.
    const listCanScroll = () =>
      scrollers.some((el) => (down ? el.scrollTop > 0 : el.scrollLeft > 0));
    const engage = (a: number) => {
      mode = "drag";
      anchor = a;
      samples = [{ t: now(), a }];
      settle?.cancel();
      panel.style.transition = "none";
    };
    const onStart = (event: TouchEvent) => {
      mode = null;
      if (event.touches.length !== 1) return;
      const target = event.target as Element | null;
      if (isForeignGesture(target, panel)) return;
      const touch = event.touches[0]!;
      mode = "pending";
      a0 = along(touch);
      c0 = across(touch);
      lastA = a0;
      scrollers = scrollersBetween(target, panel, down ? "y" : "x");
    };
    const onMove = (event: TouchEvent) => {
      if (!mode || mode === "ignore") return;
      const touch = event.touches[0];
      if (!touch) return;
      const a = along(touch);
      if (mode === "pending") {
        const da = a - a0;
        const dc = across(touch) - c0;
        if (Math.abs(da) < SHEET_SLOP_PX && Math.abs(dc) < SHEET_SLOP_PX) return;
        // Across moves and moves away from the edge belong to the page's
        // lists; toward the edge, a list that can still scroll that way
        // scrolls first.
        if (Math.abs(dc) >= Math.abs(da) || da < 0) {
          mode = "ignore";
          return;
        }
        if (listCanScroll()) mode = "scroll";
        else engage(a);
      } else if (mode === "scroll" && a > lastA && !listCanScroll()) {
        // The list reached its end while the finger keeps going: the panel
        // takes over from here.
        engage(a);
      }
      lastA = a;
      if (mode !== "drag") return;
      if (event.cancelable) event.preventDefault();
      const raw = a - anchor;
      // Away from the edge it gives a little; toward it, it follows.
      const shift = raw < 0 ? raw / 4 : raw;
      samples.push({ t: now(), a });
      if (samples.length > 8) samples.shift();
      panel.style.translate = write(shift);
    };
    const onEnd = (event: TouchEvent) => {
      const dragging = mode === "drag";
      mode = null;
      if (!dragging) return;
      swallowNextClick(panel.ownerDocument);
      const lifted = event.changedTouches[0];
      const a = lifted ? along(lifted) : lastA;
      const at = now();
      const recent = samples.filter((sample) => at - sample.t <= SHEET_VELOCITY_STALE_MS);
      const first = recent[0] ?? samples[0]!;
      const speed = at - first.t > 0 ? (a - first.a) / (at - first.t) : 0;
      const travel = a - anchor;
      if (event.type !== "touchcancel" && decideSwipeRelease(travel, speed) === "close") {
        // Its own closing slide (the panel's translate transition) carries
        // on from where the finger left it, then the panel lets go of it.
        panel.style.transition = "";
        panel.style.translate = down ? "0px 100%" : "-100% 0px";
        window.setTimeout(() => {
          panel.style.translate = "";
        }, 400);
        closeRef.current();
        return;
      }
      const from = travel < 0 ? travel / 4 : travel;
      panel.style.translate = "";
      panel.style.transition = "";
      if (prefersReducedMotion() || typeof panel.animate !== "function") return;
      const { points, ms } = springKeyframes(from, 0, speed);
      settle = panel.animate(
        points.map(({ y, offset }) => ({ translate: write(y), offset })),
        { duration: ms, easing: "linear" },
      );
    };
    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onEnd);
    return () => {
      settle?.cancel();
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, panelRef, edge]);
}
