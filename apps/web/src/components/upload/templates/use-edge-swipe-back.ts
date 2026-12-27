"use client";

import { useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "@/lib/drag-motion";

/**
 * Survey's phone back gesture (home/useMobileEdgeSwipeBack.js): a swipe that
 * starts at the left edge of the screen and goes mostly sideways slides the
 * open screen right with the finger, and past a set distance (or on a quick
 * flick) goes back. Anything else (a scroll, a drag, a tap) is left alone.
 * The pure rules are exported so tests pin every number.
 */
export const EDGE_SWIPE_START_PX = 24;
export const EDGE_SWIPE_CLAIM_PX = 12;
export const EDGE_SWIPE_MAX_SETTLE_MS = 540;
export const EDGE_SWIPE_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";

// Pressing the bar's tab you are already on goes back to its list, as an
// iPhone's own tab bars do and as Survey (home/useMobileEdgeSwipeBack.js).
// PhoneHomeTabs sends this; the open screen hears it.
export const HOME_TAB_AGAIN_EVENT = "walkthru:home-tab-again";

type Gesture = { startX: number; startY: number; x: number; y: number };

export function edgeSwipeCommitDistance(viewportWidth: number): number {
  return Math.min(96, Math.max(64, viewportWidth * 0.18));
}

/** The finger has moved far enough, and sideways enough, to be a back swipe. */
export function isEdgeSwipeClaim({ startX, startY, x, y }: Gesture): boolean {
  const dx = x - startX;
  const dy = Math.abs(y - startY);
  return startX >= 0 && startX <= EDGE_SWIPE_START_PX && dx >= EDGE_SWIPE_CLAIM_PX && dx > dy * 1.25;
}

/** Let go: go back, or slide home again. Velocity in px/ms. */
export function shouldCompleteEdgeSwipe({
  distance,
  velocityX = 0,
  viewportWidth,
}: {
  distance: number;
  velocityX?: number;
  viewportWidth: number;
}): boolean {
  return velocityX > 0.35 || distance >= edgeSwipeCommitDistance(viewportWidth);
}

export function edgeSwipeSettleDuration({
  distance,
  viewportWidth,
  velocityX = 0,
  complete,
}: {
  distance: number;
  viewportWidth: number;
  velocityX?: number;
  complete: boolean;
}): number {
  const remaining = complete ? Math.max(0, viewportWidth - distance) : Math.max(0, distance);
  if (remaining <= 1) return 0;
  const speed = Math.max(Math.abs(velocityX), 0.45);
  return Math.min(EDGE_SWIPE_MAX_SETTLE_MS, Math.max(120, Math.round(remaining / speed)));
}

/**
 * Something is open over the screen (a dialog, a sheet, a menu): the edge
 * swipe belongs to it, never to the page under it (KAL-931). A native
 * <dialog> open as a modal, any modal role="dialog", and any role="menu".
 */
export const EDGE_SWIPE_BLOCKERS = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"], [role="menu"]';

export function overlayBlocksEdgeSwipe(doc: Document | undefined = typeof document === "undefined" ? undefined : document): boolean {
  return Boolean(doc?.querySelector(EDGE_SWIPE_BLOCKERS));
}

/**
 * While `enabled`, a left-edge swipe slides `surfaceRef` with the finger and
 * calls onBack once it lands past the line. Touch only: a mouse never starts it,
 * and nothing starts it while a dialog or a menu is open over the screen.
 */
export function useEdgeSwipeBack({
  enabled,
  onBack,
  surfaceRef,
}: {
  enabled: boolean;
  onBack: () => void;
  surfaceRef: RefObject<HTMLElement | null>;
}) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const back = () => onBackRef.current();
    window.addEventListener(HOME_TAB_AGAIN_EVENT, back);
    return () => window.removeEventListener(HOME_TAB_AGAIN_EVENT, back);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const surface = surfaceRef.current;
    let gesture: (Gesture & { claimed: boolean; lastX: number; lastTime: number; velocityX: number }) | null = null;
    let settleTimer = 0;
    let saved: { transform: string; transition: string; willChange: string } | null = null;

    const restore = () => {
      if (!surface || !saved) return;
      surface.style.transform = saved.transform;
      surface.style.transition = saved.transition;
      surface.style.willChange = saved.willChange;
      saved = null;
    };
    const place = (distance: number) => {
      if (!surface) return;
      const bounded = Math.min(window.innerWidth, Math.max(0, distance));
      surface.style.transform = bounded ? `translate3d(${bounded}px, 0, 0)` : saved?.transform ?? "";
    };
    const begin = () => {
      if (!surface || saved) return;
      saved = {
        transform: surface.style.transform,
        transition: surface.style.transition,
        willChange: surface.style.willChange,
      };
      surface.style.transition = "none";
      surface.style.willChange = "transform";
    };
    const settle = (complete: boolean, distance: number, velocityX: number) => {
      gesture = null;
      if (!surface || !saved) {
        if (complete) onBackRef.current();
        return;
      }
      const duration = prefersReducedMotion()
        ? 0
        : edgeSwipeSettleDuration({ distance, viewportWidth: window.innerWidth, velocityX, complete });
      surface.style.transition = `transform ${duration}ms ${EDGE_SWIPE_EASING}`;
      place(complete ? window.innerWidth : 0);
      settleTimer = window.setTimeout(() => {
        settleTimer = 0;
        if (complete) onBackRef.current();
        restore();
      }, duration + 34);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (saved) return;
      if (event.touches.length !== 1) {
        gesture = null;
        return;
      }
      const touch = event.touches[0];
      if (touch.clientX > EDGE_SWIPE_START_PX || overlayBlocksEdgeSwipe()) {
        gesture = null;
        return;
      }
      gesture = {
        startX: touch.clientX,
        startY: touch.clientY,
        x: touch.clientX,
        y: touch.clientY,
        claimed: false,
        lastX: touch.clientX,
        lastTime: event.timeStamp,
        velocityX: 0,
      };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!gesture || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const elapsed = Math.max(1, event.timeStamp - gesture.lastTime);
      gesture.velocityX = (touch.clientX - gesture.lastX) / elapsed;
      gesture.lastX = touch.clientX;
      gesture.lastTime = event.timeStamp;
      gesture.x = touch.clientX;
      gesture.y = touch.clientY;
      const dx = touch.clientX - gesture.startX;
      const dy = Math.abs(touch.clientY - gesture.startY);
      if (!gesture.claimed && (dx < -6 || (dy >= 12 && dy > Math.max(dx, 0) * 1.1))) {
        gesture = null;
        return;
      }
      if (!gesture.claimed && isEdgeSwipeClaim(gesture)) {
        gesture.claimed = true;
        begin();
      }
      if (gesture.claimed) {
        place(dx);
        if (event.cancelable) event.preventDefault();
      }
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (!gesture) return;
      const touch = event.changedTouches[0];
      if (touch) gesture.x = touch.clientX;
      if (!gesture.claimed) {
        gesture = null;
        return;
      }
      if (event.cancelable) event.preventDefault();
      const distance = Math.max(0, gesture.x - gesture.startX);
      settle(
        shouldCompleteEdgeSwipe({ distance, velocityX: gesture.velocityX, viewportWidth: window.innerWidth }),
        distance,
        gesture.velocityX,
      );
    };
    const onTouchCancel = () => {
      if (gesture?.claimed) settle(false, Math.max(0, gesture.x - gesture.startX), gesture.velocityX);
      else gesture = null;
    };

    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    document.addEventListener("touchend", onTouchEnd, { capture: true, passive: false });
    document.addEventListener("touchcancel", onTouchCancel, { capture: true, passive: true });
    return () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      restore();
      document.removeEventListener("touchstart", onTouchStart, true);
      document.removeEventListener("touchmove", onTouchMove, true);
      document.removeEventListener("touchend", onTouchEnd, true);
      document.removeEventListener("touchcancel", onTouchCancel, true);
    };
  }, [enabled, surfaceRef]);
}
