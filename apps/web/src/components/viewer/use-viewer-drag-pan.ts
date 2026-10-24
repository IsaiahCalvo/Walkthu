"use client";
import {clampViewerTransform} from "./viewer-side-room";

import { useCallback, type MutableRefObject, type RefObject } from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import { useViewerPanSpring } from "./use-viewer-pan-spring";
import { usePanDrag } from "./use-pan-drag";
import { type ViewerTransform } from "./viewer-transform";
import type { ViewerPanFrameMonitor } from "./use-viewer-wheel-navigation";

type ViewerSize = {
  w: number;
  h: number;
};

type ViewerScrollPerfSample = {
  lastAt: number;
};

type UseViewerDragPanArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  transformRef: MutableRefObject<ViewerTransform>;
  viewportSizeRef: MutableRefObject<ViewerSize>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  panFrameMonitorRef: MutableRefObject<ViewerPanFrameMonitor>;
  scrollPerfRef: MutableRefObject<ViewerScrollPerfSample>;
  applyLiveTransform: (next: ViewerTransform) => void;
  startPanFrameMonitor: () => void;
  notifyViewerInteraction: () => void;
  debugLogs?: boolean;
};

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function useViewerDragPan({
  viewportRef,
  enabled,
  transformRef,
  viewportSizeRef,
  layerNaturalRef,
  panFrameMonitorRef,
  scrollPerfRef,
  applyLiveTransform,
  startPanFrameMonitor,
  notifyViewerInteraction,
  debugLogs = false,
}: UseViewerDragPanArgs) {
  const spring = useViewerPanSpring({ viewportRef, transformRef, layerNaturalRef, applyLiveTransform });
  const onPan = useCallback((dx: number, dy: number) => {
    notifyViewerInteraction();
    startPanFrameMonitor();
    const prev = transformRef.current;
    const raw = { tx: prev.tx + dx, ty: prev.ty + dy, scale: prev.scale };
    const vw = viewportSizeRef.current.w;
    const vh = viewportSizeRef.current.h;
    const lw = layerNaturalRef.current.w;
    const lh = layerNaturalRef.current.h;
    const viewport=viewportRef.current;
    if(!viewport)return;
    const next = clampViewerTransform(raw, viewport, {w:lw,h:lh});
    if (
      debugLogs &&
      (next.tx !== raw.tx || next.ty !== raw.ty)
    ) {
      console.log("[pan:clamp]", {
        source: "drag",
        rawTx: raw.tx,
        rawTy: raw.ty,
        clampedTx: next.tx,
        clampedTy: next.ty,
        contentW: lw * raw.scale,
        contentH: lh * raw.scale,
        viewportW: vw,
        viewportH: vh,
      });
    }
    if (!spring.pan(dx, dy)) applyLiveTransform(next);
    const now = performance.now();
    const elapsedMs = Math.max(1, now - (scrollPerfRef.current.lastAt || now));
    scrollPerfRef.current.lastAt = now;
    const distancePx = Math.hypot(dx, dy);
    recordViewerPerfEvent("scroll", {
      source: "drag-pan",
      percentZoom: Math.round(next.scale * 100),
      scale: roundMetric(next.scale),
      dx: roundMetric(dx),
      dy: roundMetric(dy),
      distancePx: roundMetric(distancePx),
      scrollSpeedPxPerSecond: roundMetric(distancePx / (elapsedMs / 1000)),
      worstFrameMs: roundMetric(panFrameMonitorRef.current.worstFrameMs),
      inputBlockedOrDelayed: panFrameMonitorRef.current.worstFrameMs > 80,
    });
  }, [
    applyLiveTransform,
    spring,
    debugLogs,
    layerNaturalRef,
    notifyViewerInteraction,
    panFrameMonitorRef,
    scrollPerfRef,
    startPanFrameMonitor,
    transformRef,
    viewportSizeRef,
    viewportRef,
  ]);

  const getPosition = useCallback(() => ({
    left: -transformRef.current.tx,
    top: -transformRef.current.ty,
  }), [transformRef]);
  return usePanDrag(viewportRef, enabled, onPan, getPosition, spring);
}
