"use client";

import { useEffect, type MutableRefObject, type RefObject } from "react";
import { createWheelOverscroll, prefersReducedMotion, WHEEL_OVERSCROLL_IDLE_MS } from "./elasticEdges";
import { setViewerEdgeOffset } from "./viewer-edge-offset";
import { normalizeWheelDelta, type ViewerTransform } from "./viewer-transform";

import { clampViewerTransform, viewerSideInsets } from "./viewer-side-room";

export function useViewerEdgeNavigation({ viewportRef, zoomLayerRef, transformRef, layerNaturalRef, applyLiveTransform }: {
  viewportRef: RefObject<HTMLDivElement | null>;
  zoomLayerRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<{ w: number; h: number }>;
  applyLiveTransform: (transform: ViewerTransform) => void;
}) {
  useEffect(() => {
    const viewport = viewportRef.current, layer = zoomLayerRef.current;
    if (!viewport || !layer) return;
    const overscroll = createWheelOverscroll();
    let frame = 0, timer = 0;
    const paint = (now: number) => {
      frame = 0;
      const shown = overscroll.frame(now);
      setViewerEdgeOffset(layer, "wheel", shown.active ? -shown.x : 0, shown.active ? -shown.y : 0);
      if (shown.active) frame = requestAnimationFrame(paint);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const release = () => {
      clearTimeout(timer);
      overscroll.release(performance.now());
      if (overscroll.active()) schedule();
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) { release(); return; }
      if (prefersReducedMotion()) return;
      let dx = normalizeWheelDelta(event.deltaX, event.deltaMode, viewport.clientWidth);
      let dy = normalizeWheelDelta(event.deltaY, event.deltaMode, viewport.clientHeight);
      if (event.shiftKey && dx === 0) { dx = dy; dy = 0; }
      const vertical = Math.abs(dy) >= Math.abs(dx), delta = vertical ? dy : dx;
      if (!delta) return;
      const current = transformRef.current;
      const sideRoom = viewerSideInsets(viewport);
      const availableWidth = Math.max(80, viewport.clientWidth - sideRoom.left - sideRoom.right);
      const maximum = Math.max(0, vertical ? layerNaturalRef.current.h * current.scale - viewport.clientHeight : layerNaturalRef.current.w * current.scale - availableWidth);
      const position = Math.min(maximum, Math.max(0, vertical ? -current.ty : sideRoom.left - current.tx));
      const now = performance.now();
      const result = overscroll.wheel(vertical ? "y" : "x", {
        delta, room: delta > 0 ? maximum - position : position,
        dimension: vertical ? viewport.clientHeight : availableWidth,
        notch: event.deltaMode !== 0 || Math.max(Math.abs(dx), Math.abs(dy)) >= 50,
        cancelable: event.cancelable, now,
      });
      if (result.prevent) {
        event.preventDefault();
        if (result.scrollBy) applyLiveTransform(clampViewerTransform({ ...current, tx: current.tx - (vertical ? 0 : result.scrollBy), ty: current.ty - (vertical ? result.scrollBy : 0) }, viewport, layerNaturalRef.current));
      }
      if (overscroll.active()) schedule();
      clearTimeout(timer);
      timer = window.setTimeout(() => { overscroll.idle(performance.now()); if (overscroll.active()) schedule(); }, WHEEL_OVERSCROLL_IDLE_MS);
    };
    const visibility = () => { if (document.hidden) release(); };
    viewport.addEventListener("wheel", wheel, { passive: false, capture: true });
    viewport.addEventListener("pointerdown", release, { passive: true, capture: true });
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      viewport.removeEventListener("wheel", wheel, true);
      viewport.removeEventListener("pointerdown", release, true);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", visibility);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      overscroll.reset();
      setViewerEdgeOffset(layer, "wheel", 0, 0);
    };
  }, [viewportRef, zoomLayerRef, transformRef, layerNaturalRef, applyLiveTransform]);
}
