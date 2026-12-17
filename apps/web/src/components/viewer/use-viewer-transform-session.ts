"use client";

import {
  useCallback,
  useEffect,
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
import { isPhoneLayout } from "@/lib/phone-layout";
import {
  openingViewerSession,
  readViewerSession,
  writeViewerSession,
  type ViewerSessionSnapshot,
} from "./viewer-session";
import type { ViewerPanFrameMonitor } from "./use-viewer-wheel-navigation";
import { createLiveScale } from "./viewer-live-scale";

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
const WILL_CHANGE_IDLE_MS = 160;

export function useInitialViewerSession(walkthroughId: string) {
  const [initialViewerSession] = useState<ViewerSessionSnapshot | null>(() =>
    openingViewerSession(
      readViewerSession(walkthroughId, {
        min: MIN_SCALE,
        max: MAX_SCALE,
      }),
      isPhoneLayout(),
    ),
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
  const [liveScale] = useState(() => createLiveScale(transformState.scale));
  const transformSyncTimerRef = useRef<number | null>(null);
  const willChangeIdleTimerRef = useRef<number | null>(null);
  const userMovedRef = useRef(Boolean(initialViewerSession?.transform));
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
      setTransformState((prev) => {
        const next = typeof update === "function" ? update(prev) : update;
        transformRef.current = next;
        return next;
      });
    },
    [],
  );

  // High-frequency pan/zoom writes the CSS transform immediately so the
  // canvas responds per frame; React state catches up after interaction idle.
  // Raster re-sharpening reads transformRef from viewer-interaction signals;
  // keep this delayed sync for session persistence and page navigation.
  // Promote will-change only while moving and drop it on idle so GPU
  // compositors re-rasterize zoomed PDF tiles and vectors at native sharpness.
  const applyLiveTransform = useCallback(
    (next: ViewerTransform, options?: { immediate?: boolean }) => {
      transformRef.current = next;
      userMovedRef.current = true;
      liveScale.set(next.scale);
      const layer = zoomLayerRef.current;
      if (layer) {
        if (!options?.immediate && layer.style.willChange !== "transform") {
          layer.style.willChange = "transform";
        }
        layer.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
        if (willChangeIdleTimerRef.current !== null) {
          window.clearTimeout(willChangeIdleTimerRef.current);
          willChangeIdleTimerRef.current = null;
        }
        if (options?.immediate) {
          if (layer.style.willChange) layer.style.willChange = "auto";
        } else {
          willChangeIdleTimerRef.current = window.setTimeout(() => {
            willChangeIdleTimerRef.current = null;
            if (zoomLayerRef.current) {
              zoomLayerRef.current.style.willChange = "auto";
            }
          }, WILL_CHANGE_IDLE_MS);
        }
      }
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
        transformSyncTimerRef.current = null;
      }
      if (options?.immediate) {
        setTransform((prev) =>
          prev.tx === next.tx &&
          prev.ty === next.ty &&
          prev.scale === next.scale
            ? prev
            : next,
        );
        return;
      }
      transformSyncTimerRef.current = window.setTimeout(() => {
        transformSyncTimerRef.current = null;
        // Something placed the view since (a layout switch, a page jump):
        // syncing this older view would undo it (#559).
        if (transformRef.current !== next) return;
        setTransform((prev) =>
          prev.tx === next.tx &&
          prev.ty === next.ty &&
          prev.scale === next.scale
            ? prev
            : next,
        );
      }, TRANSFORM_REACT_SYNC_DELAY_MS);
    },
    [liveScale, setTransform],
  );

  useEffect(() => {
    liveScale.set(transformState.scale);
  }, [liveScale, transformState.scale]);

  useEffect(() => {
    return () => {
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
      }
      if (willChangeIdleTimerRef.current !== null) {
        window.clearTimeout(willChangeIdleTimerRef.current);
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
    startPanFrameMonitor,
    liveScale,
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
