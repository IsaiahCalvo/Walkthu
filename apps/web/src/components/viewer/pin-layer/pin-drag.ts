"use client";
// Pin drag hook using Pointer Events + setPointerCapture.
// Analog: use-pan-drag.ts (Phase 2) — same useEffect + cleanup pattern.
// Differences from usePanDrag: Pointer Events (not Mouse Events), setPointerCapture,
// 3px squared-distance threshold, explicit drag-start callback.
// RESEARCH.md Pattern 3 (lines 469-557).
import { useEffect, useRef, type RefObject } from "react";

type DragHandlers = {
  onDragStart: (pinId: string) => void;
  onDragMove: (pinId: string, dx: number, dy: number) => void;
  onDragEnd: (pinId: string, finalDx: number, finalDy: number) => void | Promise<void>;
};

// Per-pin cycle counter so each drag's logs share a tag — makes log filtering
// trivial when multiple pins fire interleaved events.
let DRAG_CYCLE = 0;

export function usePinDrag(
  pinRef: RefObject<HTMLElement | null>,
  pinId: string,
  enabled: boolean,
  handlers: DragHandlers,
): void {
  // Keep handlers in a ref so the effect doesn't re-run on every render. If the
  // effect re-ran mid-drag, cleanup would tear down the window pointermove/up
  // listeners and the active drag would silently die — leaving the pin stuck
  // at (0,0) with stale inline styles. With a ref, the closures inside the
  // effect always read the latest callbacks without re-attaching listeners.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) {
      console.log("[pin:drag:effect] skip — disabled", { pinId });
      return;
    }
    const el = pinRef.current;
    if (!el) {
      // CRITICAL: if pinRef is null when the effect runs, we never attach the
      // pointerdown listener, and the deps array won't re-trigger it later.
      // Surfacing this loud and early so we know to look at ref-callback timing.
      console.warn("[pin:drag:effect] skip — pinRef.current is NULL at effect run", { pinId });
      return;
    }
    console.log("[pin:drag:effect] attach", {
      pinId,
      el: { tag: el.tagName.toLowerCase(), dataPinId: el.getAttribute("data-pin-id") },
      enabled,
    });

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lastDy = 0;
    let pointerId: number | null = null;
    let cycle = 0;

    function onDown(e: PointerEvent) {
      // Left-button only (button === 0 for primary; isPrimary === true for first contact)
      if (e.button !== 0 || !e.isPrimary) {
        console.log("[pin:drag:down] ignored", { pinId, button: e.button, isPrimary: e.isPrimary });
        return;
      }
      cycle = ++DRAG_CYCLE;
      e.stopPropagation();      // critical: prevents canvas pan (usePanDrag) from triggering
      pointerId = e.pointerId;
      try {
        el!.setPointerCapture(pointerId);
      } catch (err) {
        console.warn("[pin:drag:down] setPointerCapture failed", { pinId, cycle, err });
      }
      dragging = false;          // not yet — wait for move beyond threshold
      startX = e.clientX;
      startY = e.clientY;
      lastDx = 0;
      lastDy = 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      console.log("[pin:drag:down]", { pinId, cycle, pointerId, startX, startY });
    }

    let lastMoveLog = 0;
    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist2 = dx * dx + dy * dy;
      if (!dragging && dist2 > 9 /* 3px threshold — avoids mistaking click as drag */) {
        dragging = true;
        console.log("[pin:drag:threshold]", { pinId, cycle, dx, dy, dist2 });
        handlersRef.current.onDragStart(pinId);
      }
      if (dragging) {
        lastDx = dx;
        lastDy = dy;
        // Throttle move logs — log first frame and then every ~120ms.
        const now = performance.now();
        if (now - lastMoveLog > 120) {
          lastMoveLog = now;
          console.log("[pin:drag:move]", { pinId, cycle, dx, dy, clientX: e.clientX, clientY: e.clientY });
        }
        handlersRef.current.onDragMove(pinId, dx, dy);
      }
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        if (pointerId !== null) el!.releasePointerCapture(pointerId);
      } catch (err) {
        console.warn("[pin:drag:up] releasePointerCapture failed", { pinId, cycle, err });
      }
      pointerId = null;
      console.log("[pin:drag:up]", { pinId, cycle, dragging, lastDx, lastDy, eventType: e.type });
      if (dragging) {
        handlersRef.current.onDragEnd(pinId, lastDx, lastDy);
      }
      dragging = false;
    }

    el.addEventListener("pointerdown", onDown);
    return () => {
      console.log("[pin:drag:effect] detach", { pinId });
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [pinRef, pinId, enabled]);
}
