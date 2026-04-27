"use client";

import { useEffect, type RefObject } from "react";

/**
 * Plan 02-10 FIX 3 — click-and-drag pan on a scrollable container.
 *
 * Drawboard / Adobe-style: user holds the left mouse button down on the
 * canvas and drags; the container's scrollLeft / scrollTop track the cursor
 * delta. Releases on mouseup. Skips the gesture if the mousedown lands on an
 * interactive child (button / input / anchor / textarea / select / anything
 * marked `data-no-pan`) so React's click handlers still fire normally.
 *
 * SSR-safety: registration is inside `useEffect`. AGENTS.md: "the wheel/pan
 * event listeners must be inside `useEffect` (not module top-level or render
 * body) for SSR safety."
 *
 * Phase 3 awareness: when the pin-overlay layer ships and `activeTool ===
 * "place-node"` is the current mode, the consumer should pass `enabled=false`
 * (or extend the closest() filter) so a pin-placement click isn't swallowed
 * by a pan gesture. The skip-on-interactive-target check + the optional
 * `enabled` flag is enough to compose with future tools without changes here.
 */
export function usePanDrag(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean = true,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    let active = false;
    let startX = 0;
    let startY = 0;
    let startScrollLeft = 0;
    let startScrollTop = 0;
    let prevBodyCursor = "";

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
      // Re-read scroll positions at gesture start, not at hook bind time —
      // the user may have scrolled since the last drag.
      active = true;
      startX = e.clientX;
      startY = e.clientY;
      startScrollLeft = el!.scrollLeft;
      startScrollTop = el!.scrollTop;
      prevBodyCursor = document.body.style.cursor;
      document.body.style.cursor = "grabbing";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    }

    function onMouseMove(e: MouseEvent) {
      if (!active) return;
      el!.scrollLeft = startScrollLeft - (e.clientX - startX);
      el!.scrollTop = startScrollTop - (e.clientY - startY);
    }

    function onMouseUp() {
      if (!active) return;
      active = false;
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
    };
  }, [ref, enabled]);
}
