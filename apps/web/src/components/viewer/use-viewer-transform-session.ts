"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ToolId } from "./viewer-toolbar";
import type { ZoomMode } from "./zoom-controls";
import {
  MAX_SCALE,
  MIN_SCALE,
  type ViewerTransform,
} from "./viewer-transform";
import {
  readViewerSession,
  writeViewerSession,
  type ViewerSessionSnapshot,
} from "./viewer-session";
import type { ViewerPanFrameMonitor } from "./use-viewer-wheel-navigation";
import { createZoomGlide, retargetZoomGlide, stepZoomGlide } from "./zoomGlide";
import { prefersReducedMotion, easeInOutSine, ELASTIC_ZOOM_EASE_MS } from "./elasticEdges";

type ViewerSize = {
  w: number;
  h: number;
};

type ViewerZoomPerfSample = {
  lastAt: number;
  lastScale: number;
};

type ViewerScrollPerfSample = {
  lastAt: number;
};

const PAN_FRAME_MONITOR_IDLE_MS = 250;
const TRANSFORM_REACT_SYNC_DELAY_MS = 800;
const SESSION_WRITE_DELAY_MS = 100;

export function useInitialViewerSession(walkthroughId: string) {
  const [initialViewerSession] = useState<ViewerSessionSnapshot | null>(() =>
    readViewerSession(walkthroughId, {
      min: MIN_SCALE,
      max: MAX_SCALE,
    }),
  );
  return initialViewerSession;
}

export function useViewerTransformSession({
  initialViewerSession,
  debugLogs = false,
}: {
  initialViewerSession: ViewerSessionSnapshot | null;
  debugLogs?: boolean;
}) {
  const [transformState, setTransformState] = useState<ViewerTransform>(
    () => initialViewerSession?.transform ?? { tx: 0, ty: 0, scale: 1 },
  );
  const transformRef = useRef(transformState);
  const transformListenersRef = useRef(new Set<() => void>());
  const lastNotifiedTransformRef = useRef(transformState);
  const transformStore = useMemo(() => ({
    subscribe: (listener: () => void) => {
      transformListenersRef.current.add(listener);
      return () => { transformListenersRef.current.delete(listener); };
    },
  }), []);
  const notifyTransform = useCallback((next: ViewerTransform) => {
    const previous = lastNotifiedTransformRef.current;
    if (previous.tx === next.tx && previous.ty === next.ty && previous.scale === next.scale) return;
    lastNotifiedTransformRef.current = next;
    for (const listener of transformListenersRef.current) listener();
  }, []);
  const scaleListenersRef = useRef(new Set<() => void>());
  const zoomDisplayStore = useMemo(() => ({
    getScale: () => transformRef.current.scale,
    subscribe: (listener: () => void) => {
      scaleListenersRef.current.add(listener);
      return () => { scaleListenersRef.current.delete(listener); };
    },
  }), []);
  const zoomTargetRef = useRef<ViewerTransform | null>(null);
  const zoomAnimationRef = useRef<(() => void) | null>(null);
  const elasticReturnRef = useRef(false);
  const zoomGlideRef = useRef<ReturnType<typeof createZoomGlide> | null>(null);
  const transformSyncTimerRef = useRef<number | null>(null);
  const userMovedRef = useRef(Boolean(initialViewerSession?.transform && initialViewerSession.zoomMode !== "fit-page"));
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);
  const layerNaturalRef = useRef<ViewerSize>({ w: 0, h: 0 });
  const viewportSizeRef = useRef<ViewerSize>({ w: 0, h: 0 });
  const panFrameMonitorRef = useRef<ViewerPanFrameMonitor>(
    createViewerPanFrameMonitor(),
  );
  const zoomPerfRef = useRef<ViewerZoomPerfSample>({
    lastAt: 0,
    lastScale: transformState.scale,
  });
  const scrollPerfRef = useRef<ViewerScrollPerfSample>({
    lastAt: 0,
  });
  const [zoomMode, setZoomMode] = useState<ZoomMode>(
    () => initialViewerSession?.zoomMode ?? "fit-page",
  );

  const setTransform = useCallback<Dispatch<SetStateAction<ViewerTransform>>>(
    (update) => {
      // React can replay state updaters while the live canvas has moved on.
      // Compose against the live ref and give React a plain snapshot.
      const next = typeof update === "function" ? update(transformRef.current) : update;
      transformRef.current = next;
      setTransformState(next);
    },
    [],
  );

  // High-frequency pan/zoom writes the CSS transform immediately so the
  // canvas responds per frame; React state catches up after interaction idle.
  // Raster re-sharpening reads transformRef from viewer-interaction signals;
  // keep this delayed sync for session persistence and page navigation.
  const applyLiveTransform = useCallback(
    (next: ViewerTransform) => {
      if (!elasticReturnRef.current || next.scale !== transformRef.current.scale) zoomAnimationRef.current?.();
      const scaleChanged = next.scale !== transformRef.current.scale;
      transformRef.current = next;
      userMovedRef.current = true;
      const layer = zoomLayerRef.current;
      if (layer) {
        layer.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
      }
      if (scaleChanged) for (const listener of scaleListenersRef.current) listener();
      notifyTransform(next);
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
      }
      transformSyncTimerRef.current = window.setTimeout(() => {
        transformSyncTimerRef.current = null;
        setTransform((prev) =>
          prev.tx === next.tx &&
          prev.ty === next.ty &&
          prev.scale === next.scale
            ? prev
            : next,
        );
      }, scaleChanged ? 120 : TRANSFORM_REACT_SYNC_DELAY_MS);
    },
    [setTransform, notifyTransform],
  );

  useEffect(() => notifyTransform(transformRef.current), [transformState, notifyTransform]);

  const animateToTransform = useCallback(
    (target: ViewerTransform, mode: "tween" | "chase" | "elastic" = "tween") => {
      if (prefersReducedMotion()) { applyLiveTransform(target); setTransform(target); return; }
      const now = performance.now();
      const elastic = mode === "elastic";
      const glideMode = mode === "chase" ? "chase" : "tween";
      let glide = createZoomGlide({ from: transformRef.current.scale, to: target.scale, now, mode: glideMode });
      // Retarget from the displayed value, keeping Survey's continuous glide.
      const previous = zoomGlideRef.current;
      if (!elastic && previous && zoomTargetRef.current) glide = retargetZoomGlide(previous, { to: target.scale, now, mode: glideMode });
      zoomAnimationRef.current?.();
      const from = transformRef.current;
      zoomTargetRef.current = target;
      elasticReturnRef.current = elastic;
      let frame = 0;
      let lastWritten = from, offsetX = 0, offsetY = 0;
      const cancel = () => {
        cancelAnimationFrame(frame);
        zoomAnimationRef.current = null;
        zoomTargetRef.current = null;
        zoomGlideRef.current = null;
        elasticReturnRef.current = false;
      };
      const tick = (at: number) => {
        if (elastic) {
          offsetX += transformRef.current.tx - lastWritten.tx;
          offsetY += transformRef.current.ty - lastWritten.ty;
          const progress = Math.min(1, Math.max(0, (at - now) / ELASTIC_ZOOM_EASE_MS));
          glide = { ...glide, shown: from.scale * Math.exp(Math.log(target.scale / from.scale) * easeInOutSine(progress)), done: progress >= 1 };
        } else glide = stepZoomGlide(glide, at);
        const fraction = target.scale === from.scale ? 1 : (glide.shown - from.scale) / (target.scale - from.scale);
        zoomAnimationRef.current = null;
        lastWritten = {
          tx: from.tx + (target.tx - from.tx) * fraction + offsetX,
          ty: from.ty + (target.ty - from.ty) * fraction + offsetY,
          scale: glide.shown,
        };
        applyLiveTransform(lastWritten);
        zoomGlideRef.current = glide;
        if (glide.done) {
          setTransform(lastWritten);
          cancel();
        }
        else {
          zoomAnimationRef.current = cancel;
          frame = requestAnimationFrame(tick);
        }
      };
      zoomAnimationRef.current = cancel;
      frame = requestAnimationFrame(tick);
    }, [applyLiveTransform, setTransform],
  );

  const stopZoomGlide = useCallback(() => zoomAnimationRef.current?.(), []);

  useEffect(() => {
    return () => {
      zoomAnimationRef.current?.();
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
      }
    };
  }, []);

  const stopPanFrameMonitor = useCallback(() => {
    const monitor = panFrameMonitorRef.current;
    if (monitor.rafId !== null) {
      cancelAnimationFrame(monitor.rafId);
      monitor.rafId = null;
    }
    if (monitor.idleTimer !== null) {
      window.clearTimeout(monitor.idleTimer);
      monitor.idleTimer = null;
    }
    if (debugLogs) {
      console.log("[pan:fps]", {
        worstFrameMs: Math.round(monitor.worstFrameMs * 10) / 10,
        inputBlockedOrDelayed: monitor.worstFrameMs > 80,
        scale: transformRef.current.scale,
      });
    }
    monitor.lastAt = 0;
    monitor.worstFrameMs = 0;
  }, [debugLogs]);

  const startPanFrameMonitor = useCallback(() => {
    const monitor = panFrameMonitorRef.current;
    if (monitor.idleTimer !== null) window.clearTimeout(monitor.idleTimer);
    monitor.idleTimer = window.setTimeout(
      stopPanFrameMonitor,
      PAN_FRAME_MONITOR_IDLE_MS,
    );
    if (monitor.rafId !== null) return;
    monitor.lastAt = performance.now();
    const tick = (now: number) => {
      monitor.worstFrameMs = Math.max(monitor.worstFrameMs, now - monitor.lastAt);
      monitor.lastAt = now;
      monitor.rafId = requestAnimationFrame(tick);
    };
    monitor.rafId = requestAnimationFrame(tick);
  }, [stopPanFrameMonitor]);

  useEffect(() => {
    return () => stopPanFrameMonitor();
  }, [stopPanFrameMonitor]);

  useEffect(() => {
    if (!debugLogs) return;
    console.log("[zoom:state]", {
      tx: transformState.tx,
      ty: transformState.ty,
      scale: transformState.scale,
    });
  }, [debugLogs, transformState]);

  return {
    transform: transformState,
    setTransform,
    transformRef,
    zoomMode,
    setZoomMode,
    viewportRef,
    zoomLayerRef,
    userMovedRef,
    layerNaturalRef,
    viewportSizeRef,
    panFrameMonitorRef,
    zoomPerfRef,
    scrollPerfRef,
    applyLiveTransform,
    animateToTransform,
    zoomTargetRef,
    zoomDisplayStore,
    transformStore,
    stopZoomGlide,
    startPanFrameMonitor,
  };
}

export function usePersistViewerSession({
  walkthroughId,
  activeTool,
  zoomMode,
  activePageKey,
  transform,
}: {
  walkthroughId: string;
  activeTool: ToolId;
  zoomMode: ZoomMode;
  activePageKey: string | null;
  transform: ViewerTransform;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      writeViewerSession(walkthroughId, {
        activeTool,
        zoomMode,
        activePageKey,
        transform,
      });
    }, SESSION_WRITE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeTool, activePageKey, transform, walkthroughId, zoomMode]);
}

function createViewerPanFrameMonitor(): ViewerPanFrameMonitor {
  return {
    rafId: null,
    idleTimer: null,
    lastAt: 0,
    worstFrameMs: 0,
  };
}
