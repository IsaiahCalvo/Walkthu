"use client";

import { useEffect, type RefObject } from "react";
import { hasOpenLightPopover } from "@/lib/dismiss-rules";
import { replaceMarkSelection } from "./replace-mark-selection";

/** A press that moves further than this (CSS px) is a drag, not a tap. */
export const GROUND_TAP_SLOP_PX = 8;
/** A finger held longer than this (ms) is not a tap. */
export const GROUND_TAP_MS = 350;

type Down = { id: number; x: number; y: number; at: number; pointerType: string };

/**
 * Is this press on the ground round the pages, with nothing under it?
 * Pages are `[data-page-key]` boxes; controls and open layers never count.
 */
export function isGroundTarget(viewport: Element, target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !viewport.contains(target)) return false;
  return !target.closest(
    "[data-page-key], button, input, textarea, select, a, [role='menu'], [role='dialog'], [data-selection-handle], [data-no-ground-tap]",
  );
}

/**
 * A tap on the ground round the pages drops the pick of marks and Nodes, as
 * a tap there does in Survey and Drawboard. A drag, a pinch or a long press
 * there does not, and with a light popover open the tap only closes it (R2).
 */
export function useGroundTapClears({
  viewportRef,
  walkthroughId,
  enabled,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  walkthroughId: string | null | undefined;
  enabled: boolean;
}) {
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !walkthroughId || !viewport) return;
    let down: Down | null = null;
    const onDown = (event: PointerEvent) => {
      // A second finger's press drops the first finger's tap.
      down =
        event.isPrimary && event.button === 0 && !hasOpenLightPopover() &&
        isGroundTarget(viewport, event.target)
          ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, pointerType: event.pointerType }
          : null;
    };
    const onUp = (event: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || start.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > GROUND_TAP_SLOP_PX) return;
      if (start.pointerType === "touch" && event.timeStamp - start.at > GROUND_TAP_MS) return;
      replaceMarkSelection(walkthroughId, { nativeIds: [] });
    };
    const onCancel = () => {
      down = null;
    };
    // A second finger (a pinch) is never a tap, even if the engine keeps its
    // pointer from reaching the viewport.
    const onTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) down = null;
    };
    viewport.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("touchstart", onTouch, { capture: true, passive: true });
    return () => {
      viewport.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("touchstart", onTouch, { capture: true });
    };
  }, [enabled, viewportRef, walkthroughId]);
}
