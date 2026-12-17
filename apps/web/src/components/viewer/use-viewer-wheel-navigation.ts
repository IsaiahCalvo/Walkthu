"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import type { ZoomMode } from "./zoom-controls";
import { createWheelZoomController } from "./viewer-wheel-zoom";
import { createAxisSnap, WHEEL_AXIS_SNAP } from "@/vendor/survey-viewer/src/utils/panAxisRules";
import { createWheelOverscroll, WHEEL_OVERSCROLL_IDLE_MS } from "@/vendor/survey-viewer/src/utils/elasticEdges";
import { readZoomLimits } from "./viewer-zoom-limits";
import { isPhoneWidth } from "./use-phone-width";
import { prefersReducedMotion } from "./transform-glide";
import {
  WHEEL_PAN_SPEED,
  WHEEL_SHIFT_PAN_SPEED,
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

    let zoomFrameRafId: number | null = null;
    let zoomFrameLastAt = 0;
    let zoomWorstFrameMs = 0;
    let zoomIdleTimer: number | null = null;

    let pendingPanDx = 0;
    let pendingPanDy = 0;
    let panRafId: number | null = null;

    // Survey's desk edge bounce (elasticEdges.js createWheelOverscroll,
    // PdfjsViewerContainer.jsx:4386): a wheel or touchpad scroll that runs
    // past the top, the bottom or a side stretches with resistance and
    // springs home; a fling into an edge bounces off it; a mouse notch gives
    // a small pulse. `rest` is the view inside the edges, the stretch is
    // drawn on top of it. Anything else placing the view drops the stretch.
    const overscroll = createWheelOverscroll();
    let rest: ViewerTransform | null = null;
    let lastShown: ViewerTransform | null = null;
    let bounceRafId: number | null = null;
    let bounceIdleTimer: number | null = null;
    const bounceOn = () => !isPhoneWidth() && !prefersReducedMotion();
    const panBase = () => {
      if (rest && lastShown && transformRef.current === lastShown) return rest;
      if (overscroll.active()) overscroll.reset();
      rest = null;
      return transformRef.current;
    };
    const showWithStretch = (inside: ViewerTransform, now: number) => {
      const shift = overscroll.frame(now);
      rest = inside;
      applyLiveTransform(
        shift.active ? { scale: inside.scale, tx: inside.tx - shift.x, ty: inside.ty - shift.y } : inside,
      );
      lastShown = transformRef.current;
      return shift.active;
    };
    const paintBounce = (now: number) => {
      bounceRafId = null;
      if (!rest || transformRef.current !== lastShown) {
        overscroll.reset();
        rest = null;
        return;
      }
      notifyViewerInteraction();
      if (showWithStretch(rest, now)) bounceRafId = requestAnimationFrame(paintBounce);
    };
    const scheduleBounce = () => {
      if (bounceRafId === null && overscroll.active()) bounceRafId = requestAnimationFrame(paintBounce);
    };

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

    // Ctrl/Cmd + wheel and Safari's trackpad pinch zoom as Survey's do
    // (viewer-wheel-zoom.ts): pinch rate, rubber band past the limits and
    // the spring home, the mouse-wheel notch chase and its bounce.
    const clampView = (raw: ViewerTransform) => {
      const vw = viewportSizeRef.current.w || el.clientWidth;
      const vh = viewportSizeRef.current.h || el.clientHeight;
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampTransform(raw, vw, vh, lw, lh, 0, phoneTopInset(vw));
      if (debugLogs && (next.tx !== raw.tx || next.ty !== raw.ty)) {
        console.log("[pan:clamp]", { source: "wheel-zoom", rawTx: raw.tx, rawTy: raw.ty, clampedTx: next.tx, clampedTy: next.ty });
      }
      return next;
    };
    const rails = createAxisSnap(WHEEL_AXIS_SNAP);
    let applyLogCounter = 0;
    const zoom = createWheelZoomController({
      read: () => transformRef.current,
      clamp: clampView,
      limits: () => readZoomLimits(el, el),
      elasticAllowed: () => !isPhoneWidth(),
      reducedMotion: prefersReducedMotion,
      write: (next) => {
        const prev = transformRef.current;
        applyLiveTransform(next);
        setZoomMode("custom");
        const now = performance.now();
        const previousSampleAt = zoomPerfRef.current.lastAt || now;
        const elapsedMs = Math.max(1, now - previousSampleAt);
        const previousSampleScale = zoomPerfRef.current.lastScale;
        zoomPerfRef.current = { lastAt: now, lastScale: next.scale };
        recordViewerPerfEvent("zoom", {
          source: "wheel",
          percentZoom: Math.round(next.scale * 100),
          scale: roundMetric(next.scale),
          previousScale: roundMetric(prev.scale),
          deltaPercent: roundMetric((next.scale - prev.scale) * 100),
          zoomSpeedPercentPerSecond: roundMetric(((next.scale - previousSampleScale) * 100) / (elapsedMs / 1000)),
          worstFrameMs: roundMetric(zoomWorstFrameMs),
          inputBlockedOrDelayed: zoomWorstFrameMs > 80,
        });
        if (debugLogs && applyLogCounter++ % 10 === 0) {
          console.log("[zoom:apply]", { newScale: next.scale, tx: next.tx, ty: next.ty });
        }
      },
    });
    let lastCtrlWheelAt = -Infinity;
    let touchesDown = 0;
    let gestureScale = 1;

    const applyPanPending = () => {
      panRafId = null;
      if (pendingPanDx === 0 && pendingPanDy === 0) return;
      const dx = pendingPanDx;
      const dy = pendingPanDy;
      pendingPanDx = 0;
      pendingPanDy = 0;
      const prev = panBase();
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
      const now = performance.now();
      if (showWithStretch(next, now)) scheduleBounce();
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
        // Zoom owns the gesture: a stretch springs home under it.
        if (overscroll.active()) {
          overscroll.release(performance.now());
          scheduleBounce();
        }
        lastCtrlWheelAt = performance.now();
        if (debugLogs) {
          console.log("[zoom:wheel]", { mode: "zoom", deltaY: event.deltaY, deltaMode: event.deltaMode, scale: transformRef.current.scale });
        }
        startZoomFrameMonitor();
        const rect = el.getBoundingClientRect();
        zoom.wheel(
          { deltaY: event.deltaY, deltaMode: event.deltaMode, viewportHeight: el.clientHeight },
          { x: event.clientX - rect.left, y: event.clientY - rect.top },
        );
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
      // This event's scroll, in scroll terms (positive: down / right).
      let scrollX = 0;
      let scrollY = 0;
      const notch = event.deltaMode !== 0 || Math.max(Math.abs(wheelDeltaX), Math.abs(wheelDeltaY)) >= 50;
      if (event.shiftKey) {
        scrollX = wheelDeltaY * WHEEL_SHIFT_PAN_SPEED;
      } else if (acrossWheel) {
        scrollX = wheelDeltaY * WHEEL_PAN_SPEED;
      } else {
        // Survey's rails (panAxisRules.js, WHEEL_AXIS_SNAP): a touchpad
        // scroll that is almost straight runs exactly straight while the
        // page is wider than the view. Mouse-wheel notches are left alone.
        const fitsAcross = layerNaturalRef.current.w * transformRef.current.scale <= el.clientWidth;
        const railed = notch || fitsAcross
          ? { dx: wheelDeltaX, dy: wheelDeltaY }
          : rails.step(wheelDeltaX, wheelDeltaY, event.timeStamp || performance.now());
        scrollY = railed.dy * WHEEL_PAN_SPEED;
        scrollX = railed.dx * WHEEL_PAN_SPEED;
      }
      if (bounceOn() && (scrollX || scrollY)) {
        // How far the view can still scroll each way before an edge.
        const base = panBase();
        const vw = viewportSizeRef.current.w || el.clientWidth;
        const vh = viewportSizeRef.current.h || el.clientHeight;
        const lw = layerNaturalRef.current.w;
        const lh = layerNaturalRef.current.h;
        const at = { scale: base.scale, tx: base.tx + pendingPanDx, ty: base.ty + pendingPanDy };
        const far = clampTransform({ ...at, tx: -1e9, ty: -1e9 }, vw, vh, lw, lh, 0, phoneTopInset(vw));
        const near = clampTransform({ ...at, tx: 1e9, ty: 1e9 }, vw, vh, lw, lh, 0, phoneTopInset(vw));
        // The overscroll's clock is the frame clock (performance.now()).
        const now = performance.now();
        const feed = (axis: "x" | "y", delta: number, position: number, min: number, max: number, dimension: number) => {
          const room = Math.max(0, delta > 0 ? position - min : max - position);
          const result = overscroll.wheel(axis, { delta, room, dimension, notch, cancelable: true, now });
          return result.prevent ? result.scrollBy : delta;
        };
        // A page that fits across never stretches across (Survey's rule 1).
        if (scrollX && near.tx - far.tx > 0.5) scrollX = feed("x", scrollX, at.tx, far.tx, near.tx, vw);
        if (scrollY) scrollY = feed("y", scrollY, at.ty, far.ty, near.ty, vh);
        scheduleBounce();
        if (bounceIdleTimer !== null) window.clearTimeout(bounceIdleTimer);
        bounceIdleTimer = window.setTimeout(() => {
          bounceIdleTimer = null;
          overscroll.idle(performance.now());
          scheduleBounce();
        }, WHEEL_OVERSCROLL_IDLE_MS);
      }
      pendingPanDx -= scrollX;
      pendingPanDy -= scrollY;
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

    // Safari's trackpad pinch on a Mac or an iPad trackpad: when no
    // ctrl+wheel stream carries it, its gesture events zoom at the pointer,
    // and its gestureend lets the pinch go at once (Survey springs back at
    // gestureend, PdfjsViewerContainer.jsx:4355). A touch pinch on the glass
    // is the touch navigation's, never this.
    type SafariGesture = Event & { scale?: number; clientX?: number; clientY?: number };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gestureScale = 1;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const scale = Number((event as SafariGesture).scale) || 1;
      const factor = scale / gestureScale;
      gestureScale = scale;
      if (touchesDown > 0 || performance.now() - lastCtrlWheelAt < 250) return;
      const rect = el.getBoundingClientRect();
      const x = Number((event as SafariGesture).clientX);
      const y = Number((event as SafariGesture).clientY);
      notifyViewerInteraction();
      zoom.pinchBy(factor, {
        x: Number.isFinite(x) ? x - rect.left : el.clientWidth / 2,
        y: Number.isFinite(y) ? y - rect.top : el.clientHeight / 2,
      });
    };
    const onGestureEnd = (event: Event) => {
      event.preventDefault();
      gestureScale = 1;
      zoom.release();
    };
    const root = el.ownerDocument;
    const countTouches = (event: TouchEvent) => { touchesDown = event.touches.length; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false });
    el.addEventListener("gesturechange", onGestureChange, { passive: false });
    el.addEventListener("gestureend", onGestureEnd, { passive: false });
    for (const name of ["touchstart", "touchend", "touchcancel"] as const) {
      root.addEventListener(name, countTouches, { capture: true, passive: true });
    }
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
      for (const name of ["touchstart", "touchend", "touchcancel"] as const) {
        root.removeEventListener(name, countTouches, true);
      }
      zoom.cancel();
      if (bounceRafId !== null) cancelAnimationFrame(bounceRafId);
      if (bounceIdleTimer !== null) window.clearTimeout(bounceIdleTimer);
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
