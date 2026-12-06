"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import type { ZoomMode } from "./zoom-controls";
import {
  MAX_SCALE,
  MIN_SCALE,
  PINCH_DELTA_THRESHOLD,
  WHEEL_PAN_SPEED,
  WHEEL_SHIFT_PAN_SPEED,
  WHEEL_ZOOM_SENSITIVITY_MOUSE,
  WHEEL_ZOOM_SENSITIVITY_PINCH,
  clamp,
  clampTransform,
  normalizeWheelDelta,
  phoneTopInset,
  type ViewerTransform,
} from "./viewer-transform";

type ViewerSize = {
  w: number;
  h: number;
};

export type ViewerPanFrameMonitor = {
  rafId: number | null;
  idleTimer: number | null;
  lastAt: number;
  worstFrameMs: number;
};

type ViewerZoomPerfSample = {
  lastAt: number;
  lastScale: number;
};

type ViewerScrollPerfSample = {
  lastAt: number;
};

type UseViewerWheelNavigationArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  viewportSizeRef: MutableRefObject<ViewerSize>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  panFrameMonitorRef: MutableRefObject<ViewerPanFrameMonitor>;
  zoomPerfRef: MutableRefObject<ViewerZoomPerfSample>;
  scrollPerfRef: MutableRefObject<ViewerScrollPerfSample>;
  applyLiveTransform: (next: ViewerTransform) => void;
  startPanFrameMonitor: () => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
  debugLogs?: boolean;
  stepPage?: (direction: number) => void;
};

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function useViewerWheelNavigation({
  viewportRef,
  transformRef,
  viewportSizeRef,
  layerNaturalRef,
  panFrameMonitorRef,
  zoomPerfRef,
  scrollPerfRef,
  applyLiveTransform,
  startPanFrameMonitor,
  setZoomMode,
  notifyViewerInteraction,
  debugLogs = false,
  stepPage,
}: UseViewerWheelNavigationArgs) {
  const stepPageRef = useRef(stepPage);
  stepPageRef.current = stepPage;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let pendingFactor = 1;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let pendingEventAt = 0;
    let zoomRafId: number | null = null;
    let applyLogCounter = 0;
    let zoomFrameRafId: number | null = null;
    let zoomFrameLastAt = 0;
    let zoomWorstFrameMs = 0;
    let zoomIdleTimer: number | null = null;

    let pendingPanDx = 0;
    let pendingPanDy = 0;
    let panRafId: number | null = null;

    const stopZoomFrameMonitor = () => {
      if (zoomFrameRafId !== null) {
        cancelAnimationFrame(zoomFrameRafId);
        zoomFrameRafId = null;
      }
      if (debugLogs) {
        console.log("[zoom:fps]", {
          worstFrameMs: Math.round(zoomWorstFrameMs * 10) / 10,
          inputBlockedOrDelayed: zoomWorstFrameMs > 80,
          scale: transformRef.current.scale,
        });
      }
      zoomFrameLastAt = 0;
      zoomWorstFrameMs = 0;
    };

    const startZoomFrameMonitor = () => {
      if (zoomIdleTimer !== null) window.clearTimeout(zoomIdleTimer);
      zoomIdleTimer = window.setTimeout(stopZoomFrameMonitor, 650);
      if (zoomFrameRafId !== null) return;
      zoomFrameLastAt = performance.now();
      const tick = (now: number) => {
        zoomWorstFrameMs = Math.max(zoomWorstFrameMs, now - zoomFrameLastAt);
        zoomFrameLastAt = now;
        zoomFrameRafId = requestAnimationFrame(tick);
      };
      zoomFrameRafId = requestAnimationFrame(tick);
    };

    const applyPending = () => {
      zoomRafId = null;
      if (pendingFactor === 1) return;
      const factor = pendingFactor;
      pendingFactor = 1;
      const cx = pendingClientX;
      const cy = pendingClientY;
      const inputDelayMs = pendingEventAt
        ? Math.round((performance.now() - pendingEventAt) * 10) / 10
        : 0;

      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const localX = cx - rect.left;
      const localY = cy - rect.top;

      const prev = transformRef.current;
      const newScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
      if (newScale !== prev.scale) {
        const docX = (localX - prev.tx) / prev.scale;
        const docY = (localY - prev.ty) / prev.scale;
        const raw = {
          tx: localX - docX * newScale,
          ty: localY - docY * newScale,
          scale: newScale,
        };
        const vw = viewportSizeRef.current.w;
        const vh = viewportSizeRef.current.h;
        const lw = layerNaturalRef.current.w;
        const lh = layerNaturalRef.current.h;
        const next = clampTransform(raw, vw, vh, lw, lh, 0, phoneTopInset(vw));
        if (
          debugLogs &&
          (next.tx !== raw.tx || next.ty !== raw.ty)
        ) {
          console.log("[pan:clamp]", {
            source: "wheel-zoom",
            rawTx: raw.tx,
            rawTy: raw.ty,
            clampedTx: next.tx,
            clampedTy: next.ty,
            contentW: lw * newScale,
            contentH: lh * newScale,
            viewportW: vw,
            viewportH: vh,
          });
        }
        applyLiveTransform(next);
        const now = performance.now();
        const previousSampleAt = zoomPerfRef.current.lastAt || now;
        const elapsedMs = Math.max(1, now - previousSampleAt);
        const previousSampleScale = zoomPerfRef.current.lastScale;
        const zoomSpeedPercentPerSecond =
          ((newScale - previousSampleScale) * 100) / (elapsedMs / 1000);
        zoomPerfRef.current = { lastAt: now, lastScale: newScale };
        recordViewerPerfEvent("zoom", {
          source: "wheel",
          gesture: Math.abs(factor - 1) < 0.05 ? "pinch-or-small-wheel" : "wheel",
          percentZoom: Math.round(newScale * 100),
          scale: roundMetric(newScale),
          previousScale: roundMetric(prev.scale),
          deltaPercent: roundMetric((newScale - prev.scale) * 100),
          zoomSpeedPercentPerSecond: roundMetric(zoomSpeedPercentPerSecond),
          inputDelayMs,
          worstFrameMs: roundMetric(zoomWorstFrameMs),
          inputBlockedOrDelayed: inputDelayMs > 80 || zoomWorstFrameMs > 80,
        });

        if (debugLogs && applyLogCounter++ % 10 === 0) {
          console.log("[zoom:apply]", {
            newScale,
            tx: next.tx,
            ty: next.ty,
            cursorClientX: cx,
            cursorClientY: cy,
            cursorLocalX: localX,
            cursorLocalY: localY,
            inputDelayMs,
            inputBlockedOrDelayed: inputDelayMs > 80,
          });
        }
      }
      setZoomMode("custom");
    };

    const applyPanPending = () => {
      panRafId = null;
      if (pendingPanDx === 0 && pendingPanDy === 0) return;
      const dx = pendingPanDx;
      const dy = pendingPanDy;
      pendingPanDx = 0;
      pendingPanDy = 0;
      const prev = transformRef.current;
      const raw = {
        tx: prev.tx + dx,
        ty: prev.ty + dy,
        scale: prev.scale,
      };
      const vw = viewportSizeRef.current.w;
      const vh = viewportSizeRef.current.h;
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampTransform(raw, vw, vh, lw, lh, 0, phoneTopInset(vw));
      if (
        debugLogs &&
        (next.tx !== raw.tx || next.ty !== raw.ty)
      ) {
        console.log("[pan:clamp]", {
          source: "wheel-pan",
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
        source: "wheel-pan",
        percentZoom: Math.round(next.scale * 100),
        scale: roundMetric(next.scale),
        dx: roundMetric(dx),
        dy: roundMetric(dy),
        distancePx: roundMetric(distancePx),
        scrollSpeedPxPerSecond: roundMetric(distancePx / (elapsedMs / 1000)),
        worstFrameMs: roundMetric(panFrameMonitorRef.current.worstFrameMs),
        inputBlockedOrDelayed: panFrameMonitorRef.current.worstFrameMs > 80,
      });
    };

    let lastPagingWheel = -Infinity;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        notifyViewerInteraction();
        const isPinch = Math.abs(event.deltaY) < PINCH_DELTA_THRESHOLD;
        const sensitivity = isPinch
          ? WHEEL_ZOOM_SENSITIVITY_PINCH
          : WHEEL_ZOOM_SENSITIVITY_MOUSE;
        const eventFactor = Math.exp(-event.deltaY * sensitivity);
        if (debugLogs) {
          console.log("[zoom:wheel]", {
            mode: "zoom",
            gesture: isPinch ? "pinch" : "wheel",
            deltaY: event.deltaY,
            sensitivity,
            eventFactor,
            ctrlKey: event.ctrlKey,
            scale: transformRef.current.scale,
            tx: transformRef.current.tx,
            ty: transformRef.current.ty,
          });
        }
        startZoomFrameMonitor();
        pendingFactor *= eventFactor;
        pendingClientX = event.clientX;
        pendingClientY = event.clientY;
        pendingEventAt = performance.now();
        if (zoomRafId === null) {
          zoomRafId = requestAnimationFrame(applyPending);
        }
        return;
      }

      event.preventDefault();
      if (!event.shiftKey && stepPageRef.current && el.querySelector('[data-page-scroll="paged"]')) {
        const now = performance.now();
        const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
        if (delta !== 0 && now - lastPagingWheel > 180) stepPageRef.current(Math.sign(delta));
        lastPagingWheel = now;
        return;
      }
      notifyViewerInteraction();
      const wheelDeltaX = normalizeWheelDelta(
        event.deltaX,
        event.deltaMode,
        el.clientWidth,
      );
      const wheelDeltaY = normalizeWheelDelta(
        event.deltaY,
        event.deltaMode,
        el.clientHeight,
      );
      startPanFrameMonitor();
      // Nightly suite-match, Scroll Across: the pages run in one row, so a
      // plain mouse wheel (no sideways part) moves along the row.
      const acrossWheel =
        !event.shiftKey &&
        event.deltaX === 0 &&
        el.querySelector('[data-page-scroll="across"]') !== null;
      if (event.shiftKey) {
        pendingPanDx -= wheelDeltaY * WHEEL_SHIFT_PAN_SPEED;
      } else if (acrossWheel) {
        pendingPanDx -= wheelDeltaY * WHEEL_PAN_SPEED;
      } else {
        pendingPanDy -= wheelDeltaY * WHEEL_PAN_SPEED;
        if (event.deltaX !== 0) pendingPanDx -= wheelDeltaX * WHEEL_PAN_SPEED;
      }
      if (debugLogs) {
        console.log("[zoom:wheel]", {
          mode: "pan",
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          shiftKey: event.shiftKey,
        });
      }
      if (panRafId === null) {
        panRafId = requestAnimationFrame(applyPanPending);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (zoomRafId !== null) cancelAnimationFrame(zoomRafId);
      if (panRafId !== null) cancelAnimationFrame(panRafId);
      if (zoomIdleTimer !== null) window.clearTimeout(zoomIdleTimer);
      if (zoomFrameRafId !== null) cancelAnimationFrame(zoomFrameRafId);
    };
  }, [
    applyLiveTransform,
    debugLogs,
    layerNaturalRef,
    notifyViewerInteraction,
    panFrameMonitorRef,
    scrollPerfRef,
    setZoomMode,
    startPanFrameMonitor,
    transformRef,
    viewportRef,
    viewportSizeRef,
    zoomPerfRef,
  ]);
}
