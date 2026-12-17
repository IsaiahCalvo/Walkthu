"use client";

import { useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { installBlankPageDoubleTap } from "./blank-page-double-tap";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { clampTransform, MIN_SCALE, MAX_SCALE, phoneTopInset, type ViewerTransform } from "./viewer-transform";

import { createStylusPalmGuard } from "./stroke-layer/stylus-palm-rejection";
import { useDrawInputSettings } from "./stroke-layer/draw-input-settings";
import { isPhoneWidth } from "./use-phone-width";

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
    const uninstall = installCanvasTouchNavigation(host, {
      minScale: MIN_SCALE, maxScale: MAX_SCALE,
      canPan: () => canPan || stylusOnly,
      // Phone: a flick carries on and slows to a stop, as Survey's phone
      // viewer (a native scroll view) does. The desk keeps its dead stop.
      momentum: () => isPhoneWidth(),
      rejectTouch: guard.rejectsTouch,
      onPenStart: (event) => guard.penDown(event.pointerId),
      getTransform: () => transformRef.current,
      applyTransform: next => {
        notifyViewerInteraction();
        const vw = viewportRef.current?.clientWidth || viewportSizeRef.current.w;
        const vh = viewportRef.current?.clientHeight || viewportSizeRef.current.h;
        const layer = layerNaturalRef.current;
        const overscrollX = vw > 0 && vw < 640 ? 96 : 0;
        applyLiveTransform(clampTransform(next, vw, vh, layer.w, layer.h, overscrollX, phoneTopInset(vw)));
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
