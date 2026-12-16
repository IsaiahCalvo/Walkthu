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
} from "@/components/phone-sheet/sheet-motion";

/**
 * The phone's side panel (the left strip's Pages, Search, Bookmarks…) lets go
 * of a finger the way Survey's sheets do (useMobileSheetMotion, "SWIPE DOWN
 * ANYWHERE"), turned to the side it opens from: a swipe toward the strip
 * that starts anywhere on the panel follows the finger; let go past
 * SHEET_DISMISS_DY, or flick faster than SHEET_DISMISS_VY, and it closes;
 * otherwise it springs back from the finger's own speed. A list that
 * scrolls sideways scrolls first; up and down moves, grips, sliders and the
 * field you type in are left alone.
 *
 * The finger writes the panel's inline `translate`; letting go hands the
 * panel back to its own slide, which carries on from where the finger left
 * it.
 */
export function decideSideRelease(dx: number, vx: number): "close" | "settle" {
  if (vx <= -SHEET_DISMISS_VY) return "close";
  if (vx >= SHEET_DISMISS_VY) return "settle";
  return dx <= -SHEET_DISMISS_DY ? "close" : "settle";
}

export function usePanelSwipe(panelRef: RefObject<HTMLElement | null>, enabled: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const panel = panelRef.current;
    if (!enabled || !panel) return;
    let mode: "pending" | "drag" | "ignore" | null = null;
    let x0 = 0;
    let y0 = 0;
    let anchor = 0;
    let lastX = 0;
    let samples: Array<{ t: number; x: number }> = [];
    let scrollers: HTMLElement[] = [];
    let settle: Animation | null = null;
    const now = () => performance.now();
    const onStart = (event: TouchEvent) => {
      mode = null;
      if (event.touches.length !== 1) return;
      const target = event.target as Element | null;
      if (isForeignGesture(target, panel)) return;
      const touch = event.touches[0]!;
      mode = "pending";
      x0 = touch.clientX;
      y0 = touch.clientY;
      lastX = x0;
      scrollers = scrollersBetween(target, panel, "x");
    };
    const onMove = (event: TouchEvent) => {
      if (!mode || mode === "ignore") return;
      const touch = event.touches[0];
      if (!touch) return;
      const x = touch.clientX;
      if (mode === "pending") {
        const dx = x - x0;
        const dy = touch.clientY - y0;
        if (Math.abs(dx) < SHEET_SLOP_PX && Math.abs(dy) < SHEET_SLOP_PX) return;
        // Up and down scroll the list; toward the strip, a list that can
        // still scroll that way scrolls first.
        if (Math.abs(dy) >= Math.abs(dx) || dx > 0 || scrollers.some((el) => el.scrollLeft > 0)) {
          mode = "ignore";
          return;
        }
        mode = "drag";
        anchor = x;
        samples = [{ t: now(), x }];
        settle?.cancel();
        panel.style.transition = "none";
      }
      if (event.cancelable) event.preventDefault();
      lastX = x;
      const raw = x - anchor;
      // Toward the open side it gives a little; toward the strip it follows.
      const shift = raw > 0 ? raw / 4 : raw;
      samples.push({ t: now(), x });
      if (samples.length > 8) samples.shift();
      panel.style.translate = `${shift}px 0px`;
    };
    const onEnd = (event: TouchEvent) => {
      const dragging = mode === "drag";
      mode = null;
      if (!dragging) return;
      swallowNextClick(panel.ownerDocument);
      const x = event.changedTouches[0]?.clientX ?? lastX;
      const at = now();
      const recent = samples.filter((sample) => at - sample.t <= SHEET_VELOCITY_STALE_MS);
      const first = recent[0] ?? samples[0]!;
      const vx = at - first.t > 0 ? (x - first.x) / (at - first.t) : 0;
      const dx = x - anchor;
      if (event.type !== "touchcancel" && decideSideRelease(dx, vx) === "close") {
        // Its own closing slide (the panel's translate transition) carries
        // on from where the finger left it, then the panel lets go of it.
        panel.style.transition = "";
        panel.style.translate = "-100% 0px";
        window.setTimeout(() => {
          panel.style.translate = "";
        }, 400);
        closeRef.current();
        return;
      }
      const from = dx > 0 ? dx / 4 : dx;
      panel.style.translate = "";
      panel.style.transition = "";
      if (prefersReducedMotion() || typeof panel.animate !== "function") return;
      const { points, ms } = springKeyframes(from, 0, vx);
      settle = panel.animate(
        points.map(({ y, offset }) => ({ translate: `${y}px 0px`, offset })),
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
  }, [enabled, panelRef]);
}
