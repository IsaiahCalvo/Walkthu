"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { hasPanAnnotationAtPoint } from "./stroke-layer/pan-annotation-hit";
import { panTextOwnsPress, isPanTextTarget } from "./survey/utils/panTextSelect";
import { createPanMomentumRunner, createPanVelocityTracker } from "./panMomentum";

export type PanDragLifecycle = {
  start: () => void;
  release: (vx: number, vy: number) => { vx: number; vy: number };
};

export function usePanDrag(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onPan: (dx: number, dy: number) => void,
  getPosition?: () => { left: number; top: number },
  lifecycle?: PanDragLifecycle,
): () => void {
  const cancelMomentumRef = useRef<(() => void) | null>(null);
  const cancelMomentum = useCallback(() => cancelMomentumRef.current?.(), []);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let pointerId: number | null = null;
    let previousCursor = "";
    const position = { left: 0, top: 0 };
    const tracker = createPanVelocityTracker();
    const momentum = createPanMomentumRunner({
      getScroll: () => getPosition?.() ?? position,
      scrollBy: (dx: number, dy: number) => {
        position.left += dx;
        position.top += dy;
        onPan(-dx, -dy);
      },
    });
    function stop() { momentum.cancel(); }
    cancelMomentumRef.current = stop;
    function down(event: PointerEvent) {
      if (event.button !== 0 || pointerId !== null) return;
      const blocked=(event.target as Element | null)?.closest("button, input, a, textarea, select, [contenteditable=true], [data-no-pan]");
      // Imported text is a button for keyboard access. Pan still owns an
      // unselected mark's drag; its short release picks it in the overlay.
      if(blocked&&!blocked.matches('[data-pdf-imported-annotation-id][data-pdf-imported-annotation-selected="false"]'))return;
      if (!hasPanAnnotationAtPoint(el!, event) && panTextOwnsPress({toolIsPan:true,spaceHeld:false,state:el!.dataset.panText ?? "off",pointerType:event.pointerType,button:event.button,onTextLayer:isPanTextTarget(event.target)})) return;
      stop();
      lifecycle?.start();
      pointerId = event.pointerId;
      tracker.start(event.clientX, event.clientY, event.timeStamp);
      previousCursor = document.body.style.cursor;
      document.body.style.cursor = "grabbing";
      el!.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    }
    function move(event: PointerEvent) {
      if (pointerId !== event.pointerId) return;
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [event]) {
        const { dx, dy } = tracker.move(sample.clientX, sample.clientY, sample.timeStamp);
        position.left -= dx;
        position.top -= dy;
        onPan(dx, dy);
      }
    }
    function finish(event?: PointerEvent) {
      if (pointerId === null || (event && event.pointerId !== pointerId)) return;
      const id = pointerId;
      pointerId = null;
      document.body.style.cursor = previousCursor;
      if (el!.hasPointerCapture?.(id)) el!.releasePointerCapture(id);
      if (event?.type === "pointerup") {
        const speed = tracker.release(event.timeStamp);
        const released = lifecycle?.release(speed.vx, speed.vy) ?? speed;
        momentum.start(released.vx, released.vy);
      } else { tracker.reset(); lifecycle?.release(0, 0); }
    }
    function blur() { finish(); stop(); }
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    el.addEventListener("wheel", stop, { passive: true });
    // Toolbar zoom/fit presses live outside the viewport. Stop the coast at
    // intent time, before its next frame can cancel the new zoom animation.
    document.addEventListener("pointerdown", stop, true);
    window.addEventListener("keydown", stop, true);
    window.addEventListener("blur", blur);
    return () => {
      blur();
      cancelMomentumRef.current = null;
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      el.removeEventListener("wheel", stop);
      document.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("blur", blur);
    };
  }, [ref, enabled, onPan, getPosition, lifecycle]);
  return cancelMomentum;
}
