"use client";

import { useEffect, useRef, type RefObject } from "react";
import { createPanVelocityTracker, panEventTime } from "@/vendor/survey-viewer/src/utils/panMomentum";

/**
 * Plan 02-23 — click-and-drag pan on a virtual-canvas viewport.
 *
 * Drawboard / Adobe / Figma-style: user holds the left mouse button down on
 * the viewport and drags; the consumer's transform `tx / ty` track the
 * cursor delta 1:1. Releases on mouseup. Skips the gesture if the mousedown
 * lands on an interactive child (button / input / anchor / textarea / select
 * / anything marked `data-no-pan`) so React's click handlers still fire.
 *
 * History:
 *   - Plan 02-10 — initial registration; mutated `el.scrollLeft / scrollTop`
 *     on a native scroll container. SSR-safe via useEffect.
 *   - Plan 02-23 (THIS PLAN) — viewer became a virtual canvas (transform on a
 *     zoom layer, no native scroll). Hook now drives a transform setter the
 *     consumer owns. The `enabled` flag stays — Phase 3 will disable pan
 *     during `place-node` tool to free the click for pin placement.
 *
 * Hook signature is intentionally minimal: the consumer hands us the
 * viewport ref (still used for mousedown attach + skip-on-interactive
 * targeting) and the setter that updates the transform's translate. Cursor
 * anchoring during zoom is the consumer's responsibility — this hook ONLY
 * handles pan-drag.
 */
export function usePanDrag(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onPan: (dx: number, dy: number) => void,
  /**
   * The button came up: the drag's release speed (px/ms, pointer direction),
   * measured as Survey's is (panMomentum.js: the last 50 ms, faded by a rest
   * before letting go, carried further for a fast flick). Zero is no flick.
   */
  onRelease?: (vx: number, vy: number) => void,
  /** A press on the page: stop anything still gliding. */
  onPress?: () => void,
): void {
  const releaseRef = useRef(onRelease);
  const pressRef = useRef(onPress);
  useEffect(() => {
    releaseRef.current = onRelease;
    pressRef.current = onPress;
  });
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    let active = false;
    let lastX = 0;
    let lastY = 0;
    let prevBodyCursor = "";
    const tracker = createPanVelocityTracker();

    function onMouseDown(e: MouseEvent) {
      // Left-click only.
      if (e.button !== 0) return;
      // Don't swallow clicks on interactive children — let React handle them.
      const target = e.target as Element | null;
      if (
        target &&
        target.closest(
          "button, input, a, textarea, select, [data-no-pan]",
        )
      ) {
        return;
      }
      pressRef.current?.();
      active = true;
      lastX = e.clientX;
      lastY = e.clientY;
      tracker.start(e.clientX, e.clientY, panEventTime(e));
      prevBodyCursor = document.body.style.cursor;
      document.body.style.cursor = "grabbing";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    }

    function onMouseMove(e: MouseEvent) {
      if (!active) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      tracker.move(e.clientX, e.clientY, panEventTime(e));
      // Drag the canvas under the cursor: a rightward mouse move shifts
      // content right, so tx grows by dx (1:1 with cursor delta).
      onPan(dx, dy);
    }

    function onMouseUp(e: MouseEvent) {
      if (!active) return;
      active = false;
      const release = tracker.release(panEventTime(e));
      releaseRef.current?.(release.vx, release.vy);
      document.body.style.cursor = prevBodyCursor;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    }

    el.addEventListener("mousedown", onMouseDown);
    return () => {
      el.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      // If the hook unmounts mid-drag, restore the body cursor.
      if (active) document.body.style.cursor = prevBodyCursor;
      tracker.reset();
    };
  }, [ref, enabled, onPan]);
}
