"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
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

export type ViewerSessionRestoration = {
  scope: string;
  ready: boolean;
  snapshot: ViewerSessionSnapshot | null;
};

export function useInitialViewerSession(walkthroughId: string) {
  const [loaded, setLoaded] = useState<{
    scope: string;
    snapshot: ViewerSessionSnapshot | null;
  } | null>(null);
  // Storage is unavailable to SSR. The first hydration render must use the same defaults.
  useLayoutEffect(() => {
    // This second render intentionally reads browser-only storage after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoaded({
      scope: walkthroughId,
      snapshot: readViewerSession(walkthroughId, {
        min: MIN_SCALE,
        max: MAX_SCALE,
      }),
    });
  }, [walkthroughId]);
  return {
    scope: walkthroughId,
    ready: loaded?.scope === walkthroughId,
    snapshot: loaded?.scope === walkthroughId ? loaded.snapshot : null,
  } satisfies ViewerSessionRestoration;
}

export function useViewerTransformSession({
  initialViewerSession,
  restoration,
  debugLogs = false,
}: {
  initialViewerSession: ViewerSessionSnapshot | null;
  restoration?: ViewerSessionRestoration;
  debugLogs?: boolean;
}) {
  const [transformState, setTransformState] = useState<ViewerTransform>(
    () => initialViewerSession?.transform ?? { tx: 0, ty: 0, scale: 1 },
  );
  const transformRef = useRef(transformState);
  const transformSyncTimerRef = useRef<number | null>(null);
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
  const restoredScopeRef = useRef<string | null>(null);
  const [restoredScope, setRestoredScope] = useState<string | null>(null);
  const restoreScope = restoration?.scope;
  const restoreReady = restoration?.ready;
  const restoreSnapshot = restoration?.snapshot;
  useLayoutEffect(() => {
    if (
      !restoreReady ||
      restoreScope === undefined ||
      restoredScopeRef.current === restoreScope
    ) return;
    restoredScopeRef.current = restoreScope;
    if (transformSyncTimerRef.current !== null) {
      window.clearTimeout(transformSyncTimerRef.current);
      transformSyncTimerRef.current = null;
    }
    const next = restoreSnapshot?.transform ?? { tx: 0, ty: 0, scale: 1 };
    transformRef.current = next;
    // Live pan can differ from React's last style even when both scopes saved the same view.
    if (zoomLayerRef.current) {
      zoomLayerRef.current.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
    }
    userMovedRef.current = Boolean(restoreSnapshot?.transform);
    zoomPerfRef.current = { lastAt: 0, lastScale: next.scale };
    scrollPerfRef.current = { lastAt: 0 };
    setTransformState(next);
    setZoomMode(restoreSnapshot?.zoomMode ?? "fit-page");
    setRestoredScope(restoreScope);
  }, [restoreReady, restoreScope, restoreSnapshot]);

  const setTransform = useCallback<Dispatch<SetStateAction<ViewerTransform>>>(
    (update) => {
      // A page jump supersedes queued live-sync work. Its own timer clears
      // itself before committing through this setter.
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
        transformSyncTimerRef.current = null;
      }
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
  const applyLiveTransform = useCallback(
    (next: ViewerTransform) => {
      transformRef.current = next;
      userMovedRef.current = true;
      const layer = zoomLayerRef.current;
      if (layer) {
        layer.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
      }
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
      }, TRANSFORM_REACT_SYNC_DELAY_MS);
    },
    [setTransform],
  );

  useEffect(() => {
    return () => {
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
    sessionRestored: !restoration || restoredScope === restoration.scope,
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
  };
}

export function usePersistViewerSession({
  enabled = true,
  walkthroughId,
  activeTool,
  zoomMode,
  activePageKey,
  transform,
}: {
  enabled?: boolean;
  walkthroughId: string;
  activeTool: ToolId;
  zoomMode: ZoomMode;
  activePageKey: string | null;
  transform: ViewerTransform;
}) {
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      writeViewerSession(walkthroughId, {
        activeTool,
        zoomMode,
        activePageKey,
        transform,
      });
    }, SESSION_WRITE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeTool, activePageKey, enabled, transform, walkthroughId, zoomMode]);
}

function createViewerPanFrameMonitor(): ViewerPanFrameMonitor {
  return {
    rafId: null,
    idleTimer: null,
    lastAt: 0,
    worstFrameMs: 0,
  };
}
