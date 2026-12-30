"use client";

import { useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { installBlankPageDoubleTap } from "./blank-page-double-tap";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { clampTransform, MIN_SCALE, MAX_SCALE, phoneTopInset, type ViewerTransform } from "./viewer-transform";

import { createStylusPalmGuard } from "./stroke-layer/stylus-palm-rejection";
import { useDrawInputSettings } from "./stroke-layer/draw-input-settings";
import { readZoomLimits } from "./viewer-zoom-limits";
import { surveyTouchMotion } from "./survey-touch-motion";

type Size = { w: number; h: number };
type Options = {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  viewportSizeRef: MutableRefObject<Size>;
  layerNaturalRef: MutableRefObject<Size>;
  canPan: boolean;
  panTool: boolean;
  zoomLayerRef: RefObject<HTMLDivElement | null>;
  isActive: boolean;
  applyLiveTransform: (next: ViewerTransform) => void;
  notifyViewerInteraction: () => void;
  setZoomMode: (mode: "custom" | "fit-page") => void;
};

const MARK_DRAG_TARGETS = "[data-selection-handle], [data-box-move-grip], [data-poly-vertex], [data-add-vertex], [data-picked-ink]";

/** A touch on a handle, a vertex or the picked mark's body starts that mark's drag. */
export function startsMarkDrag(target: EventTarget | null, host: ParentNode): boolean {
  const element = target as Element | null;
  if (!element || typeof element.closest !== "function") return false;
  if (element.closest(MARK_DRAG_TARGETS)) return true;
  const hit = element.closest("[data-stroke-hit-segment]")?.getAttribute("data-stroke-hit-segment");
  if (!hit) return false;
  const id = hit.slice(0, hit.lastIndexOf(":"));
  return [...host.querySelectorAll("[data-stroke-selection]")].some((frame) => frame.getAttribute("data-stroke-selection") === id);
}

export function useViewerTouchNavigation({ viewportRef, transformRef, viewportSizeRef, layerNaturalRef,
  canPan, panTool, zoomLayerRef, isActive, applyLiveTransform, notifyViewerInteraction, setZoomMode }: Options) {
  const { stylusOnly } = useDrawInputSettings();
  const guardRef = useRef<ReturnType<typeof createStylusPalmGuard> | null>(null);
  guardRef.current ??= createStylusPalmGuard();
  useEffect(() => {
    const host = viewportRef.current;
    if (!host || !isActive) return;
    const guard = guardRef.current!;
    const root = host.ownerDocument;
    const end = (event: PointerEvent) => {
      if (event.pointerType === "pen") guard.penEnd(event.pointerId);
    };
    const reset = () => guard.reset();
    root.addEventListener("pointerup", end, true);
    root.addEventListener("pointercancel", end, true);
    root.addEventListener("lostpointercapture", end, true);
    root.defaultView?.addEventListener("blur", reset);
    // Survey's zoom limits for this page and device, read again at most
    // twice a second (a pinch asks every frame).
    let limitsAt = -Infinity;
    let limits = readZoomLimits(viewportRef.current, zoomLayerRef.current);
    const zoomLimits = () => {
      const now = performance.now();
      if (now - limitsAt > 500) {
        limits = readZoomLimits(viewportRef.current, zoomLayerRef.current);
        limitsAt = now;
      }
      return limits;
    };
    const uninstall = installCanvasTouchNavigation(host, {
      minScale: MIN_SCALE, maxScale: MAX_SCALE,
      zoomLimits,
      canPan: () => canPan || stylusOnly,
      // Every touch pan glides on after the finger lifts, on a phone and on a
      // tablet or touch screen alike, as Survey's does (panMomentum.js: one
      // flick for every touch surface).
      momentum: () => true,
      // A drag that started on a handle, a vertex or the picked mark moves
      // the mark, so its lift must not throw the plan.
      noFlick: (target) => startsMarkDrag(target, host),
      rejectTouch: guard.rejectsTouch,
      onPenStart: (event) => guard.penDown(event.pointerId),
      getTransform: () => transformRef.current,
      // Survey's motion: the rubber band past the zoom limits and the page
      // edges, the springs home and the flick (survey-touch-motion.ts).
      motion: surveyTouchMotion,
      clampView: (next) => {
        const vw = viewportRef.current?.clientWidth || viewportSizeRef.current.w;
        const vh = viewportRef.current?.clientHeight || viewportSizeRef.current.h;
        const layer = layerNaturalRef.current;
        const overscrollX = vw > 0 && vw < 640 ? 96 : 0;
        return {
          transform: clampTransform(next, vw, vh, layer.w, layer.h, overscrollX, phoneTopInset(vw)),
          width: vw,
          height: vh,
          // A page that fits across never moves across (Survey's rule 1).
          lockX: overscrollX === 0 && layer.w * next.scale <= vw,
        };
      },
      // The navigation clamps (and stretches past the edges) itself.
      applyTransform: next => {
        notifyViewerInteraction();
        applyLiveTransform(next);
        setZoomMode("custom");
      },
    });
    const removeDoubleTap = panTool ? installBlankPageDoubleTap(host, {
      layer: () => zoomLayerRef.current,
      size: () => layerNaturalRef.current,
      transform: () => transformRef.current,
      reject: guard.rejectsTouch,
      apply: (next, mode) => {
        notifyViewerInteraction();
        applyLiveTransform(next);
        setZoomMode(mode);
      },
    }) : null;
    return () => {
      removeDoubleTap?.();
      uninstall();
      root.removeEventListener("pointerup", end, true);
      root.removeEventListener("pointercancel", end, true);
      root.removeEventListener("lostpointercapture", end, true);
      root.defaultView?.removeEventListener("blur", reset);
      reset();
    };
  }, [stylusOnly, viewportRef, transformRef, viewportSizeRef, layerNaturalRef, canPan, panTool, zoomLayerRef, isActive,
    applyLiveTransform, notifyViewerInteraction, setZoomMode]);
}
