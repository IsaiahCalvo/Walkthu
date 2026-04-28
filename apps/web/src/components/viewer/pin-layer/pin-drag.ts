"use client";
// Pin drag hook using Pointer Events + setPointerCapture.
// Analog: use-pan-drag.ts (Phase 2) — same useEffect + cleanup pattern.
// Differences from usePanDrag: Pointer Events (not Mouse Events), setPointerCapture,
// 3px squared-distance threshold, explicit drag-start callback.
// RESEARCH.md Pattern 3 (lines 469-557).
import { useEffect, type RefObject } from "react";

type DragHandlers = {
  onDragStart: (pinId: string) => void;
  onDragMove: (pinId: string, dx: number, dy: number) => void;
  onDragEnd: (pinId: string, finalDx: number, finalDy: number) => void | Promise<void>;
};

export function usePinDrag(
  pinRef: RefObject<HTMLElement | null>,
  pinId: string,
  enabled: boolean,
  handlers: DragHandlers,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = pinRef.current;
    if (!el) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lastDy = 0;
    let pointerId: number | null = null;

    function onDown(e: PointerEvent) {
      // Left-button only (button === 0 for primary; isPrimary === true for first contact)
      if (e.button !== 0 || !e.isPrimary) return;
      e.stopPropagation();      // critical: prevents canvas pan (usePanDrag) from triggering
      pointerId = e.pointerId;
      el!.setPointerCapture(pointerId);
      dragging = false;          // not yet — wait for move beyond threshold
      startX = e.clientX;
      startY = e.clientY;
      lastDx = 0;
      lastDy = 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist2 = dx * dx + dy * dy;
      if (!dragging && dist2 > 9 /* 3px threshold — avoids mistaking click as drag */) {
        dragging = true;
        handlers.onDragStart(pinId);
      }
      if (dragging) {
        lastDx = dx;
        lastDy = dy;
        handlers.onDragMove(pinId, dx, dy);
      }
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (pointerId !== null) el!.releasePointerCapture(pointerId);
      pointerId = null;
      if (dragging) {
        handlers.onDragEnd(pinId, lastDx, lastDy);
      }
      dragging = false;
    }

    el.addEventListener("pointerdown", onDown);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [pinRef, pinId, enabled, handlers]);
}
