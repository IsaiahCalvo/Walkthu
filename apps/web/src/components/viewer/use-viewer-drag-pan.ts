"use client";

import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { createPanMomentumRunner, type PanMomentumRunner } from "@/vendor/survey-viewer-motion/panMomentum";
import { createAxisSnap, DRAG_AXIS_SNAP, type AxisSnap } from "@/vendor/survey-viewer-motion/panAxisRules";
import { prefersReducedMotion } from "./transform-glide";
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
    viewportRef,
    viewportSizeRef,
  ]);

  // Survey's Pan-tool drag glides on after the button comes up, with the
  // same flick as a finger (panMomentum.js, PdfjsViewerContainer.jsx
  // finishPan). The glide yields to anything else that moves the view.
  const runnerRef = useRef<PanMomentumRunner | null>(null);
  // Survey's rails (panAxisRules.js): a near-straight drag runs exactly
  // straight, and its glide keeps the rail it ended on. A page that fits
  // across needs none (it cannot move across).
  const railsRef = useRef<AxisSnap | null>(null);
  const onDrag = useCallback((dx: number, dy: number) => {
    railsRef.current ??= createAxisSnap(DRAG_AXIS_SNAP);
    const vw = viewportRef.current?.clientWidth || viewportSizeRef.current.w;
    const fitsAcross = !(vw > 0 && vw < 640) && layerNaturalRef.current.w * transformRef.current.scale <= vw;
    const railed = fitsAcross ? { dx, dy } : railsRef.current.step(dx, dy, performance.now());
    onPan(railed.dx, railed.dy);
  }, [layerNaturalRef, onPan, transformRef, viewportRef, viewportSizeRef]);
  const onRelease = useCallback((measuredVx: number, measuredVy: number) => {
    if (prefersReducedMotion()) return;
    const { vx, vy } = railsRef.current?.release(measuredVx, measuredVy) ?? { vx: measuredVx, vy: measuredVy };
    runnerRef.current ??= createPanMomentumRunner({
      getScroll: () => ({ left: -transformRef.current.tx, top: -transformRef.current.ty }),
      scrollBy: (dx, dy) => onPan(-dx, -dy),
    });
    runnerRef.current.start(vx, vy);
  }, [onPan, transformRef]);
  const onPress = useCallback(() => {
    runnerRef.current?.cancel("press");
    railsRef.current?.reset();
  }, []);
  useEffect(() => () => {
    runnerRef.current?.cancel("unmount");
  }, []);
  useEffect(() => {
    // A new pan source replaces the runner's write target.
    runnerRef.current?.cancel("rebind");
    runnerRef.current = null;
  }, [onPan]);

  usePanDrag(viewportRef, enabled, onDrag, onRelease, onPress);
}
