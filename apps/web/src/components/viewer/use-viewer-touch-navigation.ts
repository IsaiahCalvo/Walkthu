"use client";

import { useEffect, type MutableRefObject, type RefObject } from "react";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { clampTransform, MIN_SCALE, MAX_SCALE, phoneTopInset, type ViewerTransform } from "./viewer-transform";

type Size = { w: number; h: number };
type Options = {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  viewportSizeRef: MutableRefObject<Size>;
  layerNaturalRef: MutableRefObject<Size>;
  canPan: boolean;
  isActive: boolean;
  applyLiveTransform: (next: ViewerTransform) => void;
  notifyViewerInteraction: () => void;
  setZoomMode: (mode: "custom") => void;
};

export function useViewerTouchNavigation({ viewportRef, transformRef, viewportSizeRef, layerNaturalRef,
  canPan, isActive, applyLiveTransform, notifyViewerInteraction, setZoomMode }: Options) {
  useEffect(() => {
    const host = viewportRef.current;
    if (!host || !isActive) return;
    return installCanvasTouchNavigation(host, {
      minScale: MIN_SCALE, maxScale: MAX_SCALE,
      canPan: () => canPan,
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
  }, [viewportRef, transformRef, viewportSizeRef, layerNaturalRef, canPan, isActive,
    applyLiveTransform, notifyViewerInteraction, setZoomMode]);
}
