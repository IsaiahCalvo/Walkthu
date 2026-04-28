"use client";
import { useEffect, useRef, type RefObject } from "react";
import { clampToRadius, shouldStartPopupDrag } from "./popup-behavior";

export type PopupDragHandlers = {
  onDragStart: () => void;
  onDragMove: (offset: { dx: number; dy: number }) => void; // already clamped
  onDragEnd: () => void;
};

/**
 * Pointer-event drag for the popup card. Anchored to the popup header element.
 * Clamped to `radius` px from the pin (D-22 — UI-SPEC default 200px).
 *
 * Follows the same Pointer Events + setPointerCapture + window-listener pattern
 * as usePinDrag (Plan 04 / PATTERNS.md §"pin-layer/pin-drag.ts").
 *
 * Handlers are stashed in a ref so the effect's deps stay stable across renders
 * — see the matching note in pin-drag.ts.
 */
export function usePopupDrag(
  headerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  radius: number,
  handlers: PopupDragHandlers,
): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    const el = headerRef.current;
    if (!el) return;
    const header = el; // narrowed non-null alias for use inside closures

    let pointerId: number | null = null;
    let startX = 0,
      startY = 0;
    let dragging = false;

    function onDown(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary) return;
      if (!shouldStartPopupDrag(e.target)) return;
      pointerId = e.pointerId;
      header.setPointerCapture(pointerId);
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging && dx * dx + dy * dy > 9) {
        dragging = true;
        handlersRef.current.onDragStart();
      }
      if (dragging) {
        handlersRef.current.onDragMove(clampToRadius({ dx, dy }, radius));
      }
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (pointerId !== null) header.releasePointerCapture(pointerId);
      pointerId = null;
      if (dragging) handlersRef.current.onDragEnd();
      dragging = false;
    }

    el.addEventListener("pointerdown", onDown);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [headerRef, enabled, radius]);
}
