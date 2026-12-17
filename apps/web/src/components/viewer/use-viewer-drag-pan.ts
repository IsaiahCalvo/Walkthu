"use client";

import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { createPanMomentumRunner, type PanMomentumRunner } from "@/vendor/survey-viewer/src/utils/panMomentum";
import { createAxisSnap, DRAG_AXIS_SNAP, type AxisSnap } from "@/vendor/survey-viewer/src/utils/panAxisRules";
import {
  capBounceVelocity,
  criticallyDampedSpring,
  inverseRubberBand,
  rubberBand,
} from "@/vendor/survey-viewer/src/utils/elasticEdges";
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
  // Survey: a mouse drag past an edge stretches with the finger's rubber
  // band and springs home when the button comes up (beginElasticPan /
  // releaseElasticPan, PdfjsViewerContainer.jsx). `drag` is the view the
  // mouse asks for, before the edges; what shows is clamped plus the band.
  const dragRef = useRef<ViewerTransform | null>(null);
  const shownRef = useRef<ViewerTransform | null>(null);
  const springRef = useRef<number | null>(null);
  const viewBounds = useCallback((raw: ViewerTransform) => {
    const vw = viewportRef.current?.clientWidth || viewportSizeRef.current.w;
    const vh = viewportRef.current?.clientHeight || viewportSizeRef.current.h;
    const lw = layerNaturalRef.current.w;
    const lh = layerNaturalRef.current.h;
    const overscrollX = vw > 0 && vw < 640 ? 96 : 0;
    return {
      rest: clampTransform(raw, vw, vh, lw, lh, overscrollX, phoneTopInset(vw)),
      w: vw,
      h: vh,
      lockX: overscrollX === 0 && lw * raw.scale <= vw,
    };
  }, [layerNaturalRef, viewportRef, viewportSizeRef]);
  const stopSpring = useCallback(() => {
    if (springRef.current !== null) cancelAnimationFrame(springRef.current);
    springRef.current = null;
  }, []);
  const onDrag = useCallback((dx: number, dy: number) => {
    railsRef.current ??= createAxisSnap(DRAG_AXIS_SNAP);
    const vw = viewportRef.current?.clientWidth || viewportSizeRef.current.w;
    const fitsAcross = !(vw > 0 && vw < 640) && layerNaturalRef.current.w * transformRef.current.scale <= vw;
    const railed = fitsAcross ? { dx, dy } : railsRef.current.step(dx, dy, performance.now());
    if (prefersReducedMotion()) {
      onPan(railed.dx, railed.dy);
      return;
    }
    const shown = transformRef.current;
    let raw = dragRef.current;
    if (!raw || shownRef.current !== shown) {
      // The drag starts (or something else moved the view): carry what shows
      // past an edge on as mouse travel, so nothing jumps.
      const b = viewBounds(shown);
      raw = {
        scale: shown.scale,
        tx: b.rest.tx + (b.lockX ? 0 : inverseRubberBand(shown.tx - b.rest.tx, b.w)),
        ty: b.rest.ty + inverseRubberBand(shown.ty - b.rest.ty, b.h),
      };
    }
    raw = { scale: raw.scale, tx: raw.tx + railed.dx, ty: raw.ty + railed.dy };
    dragRef.current = raw;
    const b = viewBounds(raw);
    const stretchX = b.lockX ? 0 : rubberBand(raw.tx - b.rest.tx, b.w);
    const stretchY = rubberBand(raw.ty - b.rest.ty, b.h);
    if (!stretchX && !stretchY) {
      onPan(b.rest.tx - shown.tx, b.rest.ty - shown.ty);
    } else {
      notifyViewerInteraction();
      applyLiveTransform({ scale: raw.scale, tx: b.rest.tx + stretchX, ty: b.rest.ty + stretchY });
    }
    shownRef.current = transformRef.current;
  }, [applyLiveTransform, layerNaturalRef, notifyViewerInteraction, onPan, transformRef, viewBounds, viewportRef, viewportSizeRef]);
  const onRelease = useCallback((measuredVx: number, measuredVy: number) => {
    dragRef.current = null;
    if (prefersReducedMotion()) return;
    const { vx, vy } = railsRef.current?.release(measuredVx, measuredVy) ?? { vx: measuredVx, vy: measuredVy };
    const shown = transformRef.current;
    const b = viewBounds(shown);
    const x0 = b.lockX ? 0 : shown.tx - b.rest.tx;
    const y0 = shown.ty - b.rest.ty;
    if (Math.abs(x0) > 0.5 || Math.abs(y0) > 0.5) {
      // Let go past an edge: it springs home (critically damped, omega 11),
      // carrying the drag's speed on that axis, capped at 30% of the view.
      const rest = b.rest;
      const v0x = x0 ? capBounceVelocity(vx * 1000, b.w) : 0;
      const v0y = y0 ? capBounceVelocity(vy * 1000, b.h) : 0;
      const t0 = performance.now();
      let last: ViewerTransform | null = shown;
      const tick = (now: number) => {
        springRef.current = null;
        if (transformRef.current !== last) return;
        const t = Math.max(0, now - t0) / 1000;
        const sx = criticallyDampedSpring(x0, v0x, t);
        const sy = criticallyDampedSpring(y0, v0y, t);
        const done = Math.abs(sx.x) < 0.25 && Math.abs(sy.x) < 0.25 && Math.abs(sx.v) < 5 && Math.abs(sy.v) < 5;
        notifyViewerInteraction();
        applyLiveTransform(done ? rest : { scale: rest.scale, tx: rest.tx + sx.x, ty: rest.ty + sy.x });
        last = transformRef.current;
        if (!done) springRef.current = requestAnimationFrame(tick);
      };
      stopSpring();
      springRef.current = requestAnimationFrame(tick);
      return;
    }
    runnerRef.current ??= createPanMomentumRunner({
      getScroll: () => ({ left: -transformRef.current.tx, top: -transformRef.current.ty }),
      scrollBy: (dx, dy) => onPan(-dx, -dy),
    });
    runnerRef.current.start(vx, vy);
  }, [applyLiveTransform, notifyViewerInteraction, onPan, stopSpring, transformRef, viewBounds]);
  const onPress = useCallback(() => {
    runnerRef.current?.cancel("press");
    railsRef.current?.reset();
    // A press catches a spring where it is: the drag carries on from there.
    stopSpring();
    dragRef.current = null;
  }, [stopSpring]);
  useEffect(() => () => {
    runnerRef.current?.cancel("unmount");
    stopSpring();
  }, [stopSpring]);
  useEffect(() => {
    // A new pan source replaces the runner's write target.
    runnerRef.current?.cancel("rebind");
    runnerRef.current = null;
  }, [onPan]);

  usePanDrag(viewportRef, enabled, onDrag, onRelease, onPress);
}
