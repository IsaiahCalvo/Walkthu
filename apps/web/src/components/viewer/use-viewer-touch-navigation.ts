"use client";

import { useEffect, type MutableRefObject, type RefObject } from "react";
import { clamp, clampTransform, MIN_SCALE, type ViewerTransform } from "./viewer-transform";
import { getDocumentMinimumScale } from "./pdfZoomMath";
import { measureViewerPages } from "./viewer-fit";
import { rubberScale, rubberBand, createOffsetSpring, inverseRubberBand, prefersReducedMotion } from "./elasticEdges";
import { viewerMaximumScale } from "./viewer-scale-limits";
import { setViewerEdgeOffset } from "./viewer-edge-offset";
import { unresistedZoom } from "./zoom-resistance";

export function useViewerTouchNavigation({ viewportRef, transformRef, layerNaturalRef, applyLiveTransform, animateToTransform, notifyViewerInteraction, setZoomMode }: {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<{ w: number; h: number }>;
  applyLiveTransform: (transform: ViewerTransform) => void;
  animateToTransform?: (transform: ViewerTransform, mode?: "tween" | "chase" | "elastic") => void;
  notifyViewerInteraction: () => void;
  setZoomMode: (mode: "custom") => void;
}) {
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const edge = createOffsetSpring();
    let edgeFrame = 0;
    const paintEdge = (x: number, y: number) => setViewerEdgeOffset(viewport.querySelector("[data-viewer-zoom-layer]"), "pinch", x, y);
    const releaseEdge = () => {
      edge.release(performance.now());
      const tick = (now: number) => {
        edgeFrame = 0;
        const shown = edge.frame(now);
        paintEdge(shown.x, shown.y);
        if (shown.active && !edge.held()) edgeFrame = requestAnimationFrame(tick);
      };
      if (!edgeFrame && edge.active()) edgeFrame = requestAnimationFrame(tick);
    };
    const pointers = new Map<number, PointerEvent>();
    let pinch: { distance: number; scale: number; docX: number; docY: number; minimum: number; maximum: number } | null = null;
    let cancellingInk = false;
    function pair() {
      const [a, b] = Array.from(pointers.values());
      if (!a || !b) return null;
      const rect = viewport!.getBoundingClientRect();
      return { x: (a.clientX + b.clientX) / 2 - rect.left, y: (a.clientY + b.clientY) / 2 - rect.top, distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
    }
    function down(event: PointerEvent) {
      if (event.pointerType !== "touch" || (event.target as Element)?.closest("button,input,textarea,select,[contenteditable=true],[data-no-pan]")) return;
      pointers.set(event.pointerId, event);
      const points = pair();
      if (!points || points.distance <= 0) return;
      const current = transformRef.current;
      const pages = measureViewerPages(viewport!, current);
      const minimum = getDocumentMinimumScale({ viewportWidth: viewport!.clientWidth, viewportHeight: viewport!.clientHeight, pageHeights: pages.map(p => p.height), pageWidths: pages.map(p => p.width), pageGap: 16 });
      const maximum = viewerMaximumScale();
      cancelAnimationFrame(edgeFrame);
      edgeFrame = 0;
      const caught = edge.frame(performance.now());
      edge.set(caught.x, caught.y);
      pinch = {
        distance: points.distance, scale: prefersReducedMotion() ? current.scale : unresistedZoom(current.scale, minimum, maximum),
        docX: (points.x - current.tx - inverseRubberBand(caught.x, viewport!.clientWidth)) / current.scale, docY: (points.y - current.ty - inverseRubberBand(caught.y, viewport!.clientHeight)) / current.scale,
        minimum, maximum,
      };
      // A second finger belongs to navigation. End the first pointer's ink
      // ownership before the page starts moving beneath it.
      cancellingInk = true;
      for (const pointer of pointers.values()) {
        pointer.target?.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: pointer.pointerId, pointerType: "touch" }));
      }
      cancellingInk = false;
      for (const pointer of pointers.values()) viewport!.setPointerCapture?.(pointer.pointerId);
      event.preventDefault();
      event.stopPropagation();
    }
    function move(event: PointerEvent) {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, event);
      if (!pinch) return;
      const points = pair();
      if (!points) return;
      event.preventDefault();
      event.stopPropagation();
      const rawScale = pinch.scale * points.distance / pinch.distance;
      const scale = prefersReducedMotion() ? clamp(rawScale, Math.max(MIN_SCALE, pinch.minimum), pinch.maximum) : rubberScale(rawScale, Math.max(MIN_SCALE, pinch.minimum), pinch.maximum);
      notifyViewerInteraction();
      const raw = { tx: points.x - pinch.docX * scale, ty: points.y - pinch.docY * scale, scale };
      const bounded = clampTransform(raw, viewport!.clientWidth, viewport!.clientHeight, layerNaturalRef.current.w, layerNaturalRef.current.h);
      applyLiveTransform(bounded);
      const x = prefersReducedMotion() ? 0 : rubberBand(raw.tx - bounded.tx, viewport!.clientWidth);
      const y = prefersReducedMotion() ? 0 : rubberBand(raw.ty - bounded.ty, viewport!.clientHeight);
      edge.set(x, y);
      paintEdge(x, y);
      setZoomMode("custom");
    }
    function end(event: PointerEvent) {
      if (cancellingInk || !pointers.has(event.pointerId)) return;
      const points = pair();
      pointers.delete(event.pointerId);
      if (viewport!.hasPointerCapture?.(event.pointerId)) viewport!.releasePointerCapture(event.pointerId);
      if (pinch) {
        event.preventDefault();
        event.stopPropagation();
        if (points) {
          const current = transformRef.current;
          const scale = clamp(current.scale, pinch.minimum, pinch.maximum);
          if (current.scale !== scale) {
            const target = clampTransform({ scale, tx: points.x - (points.x - current.tx) * scale / current.scale, ty: points.y - (points.y - current.ty) * scale / current.scale }, viewport!.clientWidth, viewport!.clientHeight, layerNaturalRef.current.w, layerNaturalRef.current.h);
            if (animateToTransform) animateToTransform(target, "elastic");
            else applyLiveTransform(target);
          }
        }
      }
      if (pointers.size < 2) { pinch = null; releaseEdge(); }
    }
    const options = { capture: true, passive: false };
    viewport.addEventListener("pointerdown", down, options);
    viewport.addEventListener("pointermove", move, options);
    viewport.addEventListener("pointerup", end, options);
    viewport.addEventListener("pointercancel", end, options);
    return () => {
      cancelAnimationFrame(edgeFrame);
      paintEdge(0, 0);
      viewport.removeEventListener("pointerdown", down, options);
      viewport.removeEventListener("pointermove", move, options);
      viewport.removeEventListener("pointerup", end, options);
      viewport.removeEventListener("pointercancel", end, options);
    };
  }, [viewportRef, transformRef, layerNaturalRef, applyLiveTransform, animateToTransform, notifyViewerInteraction, setZoomMode]);
}
