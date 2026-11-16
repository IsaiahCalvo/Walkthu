"use client";

import { useEffect, type MutableRefObject, type RefObject } from "react";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { clampTransform, MIN_SCALE, MAX_SCALE, type ViewerTransform } from "./viewer-transform";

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
        const viewport = viewportSizeRef.current, layer = layerNaturalRef.current;
        applyLiveTransform(clampTransform(next, viewport.w, viewport.h, layer.w, layer.h));
        setZoomMode("custom");
      },
    });
  }, [viewportRef, transformRef, viewportSizeRef, layerNaturalRef, canPan, isActive,
    applyLiveTransform, notifyViewerInteraction, setZoomMode]);
}
