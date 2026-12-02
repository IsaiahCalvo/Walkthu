"use client";

import { useCallback, type MutableRefObject, type RefObject } from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import { usePanDrag } from "./use-pan-drag";
import { clampTransform, phoneTopInset, type ViewerTransform } from "./viewer-transform";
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
  const onPan = useCallback((dx: number, dy: number) => {
    notifyViewerInteraction();
    startPanFrameMonitor();
    const prev = transformRef.current;
    const raw = { tx: prev.tx + dx, ty: prev.ty + dy, scale: prev.scale };
    const viewport = viewportRef.current;
    const vw = viewport?.clientWidth || viewportSizeRef.current.w;
    const vh = viewport?.clientHeight || viewportSizeRef.current.h;
    const lw = layerNaturalRef.current.w;
    const lh = layerNaturalRef.current.h;
    const overscrollX = vw > 0 && vw < 640 ? 96 : 0;
    const next = clampTransform(raw, vw, vh, lw, lh, overscrollX, phoneTopInset(vw));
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
    applyLiveTransform(next);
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
    debugLogs,
    layerNaturalRef,
    notifyViewerInteraction,
    panFrameMonitorRef,
    scrollPerfRef,
    startPanFrameMonitor,
    transformRef,
    viewportSizeRef,
  ]);

  usePanDrag(viewportRef, enabled, onPan);
}
