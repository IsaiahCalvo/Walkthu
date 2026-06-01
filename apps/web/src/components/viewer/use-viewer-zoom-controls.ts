"use client";

import {
  useCallback,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import type { ZoomMode } from "./zoom-controls";
import {
  MAX_SCALE,
  MIN_SCALE,
  clamp,
  clampTransform,
  type ViewerTransform,
} from "./viewer-transform";

type ViewerSize = {
  w: number;
  h: number;
};

type ViewerZoomPerfSample = {
  lastAt: number;
  lastScale: number;
};

type UseViewerZoomControlsArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  zoomPerfRef: MutableRefObject<ViewerZoomPerfSample>;
  applyLiveTransform: (next: ViewerTransform) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
  debugLogs?: boolean;
};

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function useViewerZoomControls({
  viewportRef,
  transformRef,
  layerNaturalRef,
  zoomPerfRef,
  applyLiveTransform,
  setZoomMode,
  notifyViewerInteraction,
  debugLogs = false,
}: UseViewerZoomControlsArgs) {
  const applyZoomButton = useCallback(
    (computeNext: (oldScale: number) => number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const cw = viewport.clientWidth;
      const ch = viewport.clientHeight;
      const cx = cw / 2;
      const cy = ch / 2;

      const prev = transformRef.current;
      const newScale = clamp(
        computeNext(prev.scale),
        MIN_SCALE,
        MAX_SCALE,
      );
      if (newScale === prev.scale) return;
      const docX = (cx - prev.tx) / prev.scale;
      const docY = (cy - prev.ty) / prev.scale;
      const raw = {
        tx: cx - docX * newScale,
        ty: cy - docY * newScale,
        scale: newScale,
      };
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampTransform(raw, cw, ch, lw, lh);
      if (
        debugLogs &&
        (next.tx !== raw.tx || next.ty !== raw.ty)
      ) {
        console.log("[pan:clamp]", {
          source: "zoom-button",
          rawTx: raw.tx,
          rawTy: raw.ty,
          clampedTx: next.tx,
          clampedTy: next.ty,
          contentW: lw * newScale,
          contentH: lh * newScale,
          viewportW: cw,
          viewportH: ch,
        });
      }
      notifyViewerInteraction();
      applyLiveTransform(next);
      const now = performance.now();
      const elapsedMs = Math.max(1, now - (zoomPerfRef.current.lastAt || now));
      const previousSampleScale = zoomPerfRef.current.lastScale;
      zoomPerfRef.current = { lastAt: now, lastScale: newScale };
      recordViewerPerfEvent("zoom", {
        source: "button-or-typed",
        percentZoom: Math.round(newScale * 100),
        scale: roundMetric(newScale),
        previousScale: roundMetric(prev.scale),
        deltaPercent: roundMetric((newScale - prev.scale) * 100),
        zoomSpeedPercentPerSecond: roundMetric(
          ((newScale - previousSampleScale) * 100) / (elapsedMs / 1000),
        ),
      });
    },
    [
      applyLiveTransform,
      debugLogs,
      layerNaturalRef,
      notifyViewerInteraction,
      transformRef,
      viewportRef,
      zoomPerfRef,
    ],
  );

  const onZoomIn = useCallback(() => {
    applyZoomButton((scale) => scale * 1.2);
    setZoomMode("custom");
  }, [applyZoomButton, setZoomMode]);

  const onZoomOut = useCallback(() => {
    applyZoomButton((scale) => scale / 1.2);
    setZoomMode("custom");
  }, [applyZoomButton, setZoomMode]);

  const onZoomPercentChange = useCallback(
    (percent: number) => {
      applyZoomButton(() => percent / 100);
      setZoomMode("custom");
    },
    [applyZoomButton, setZoomMode],
  );

  const onFitPage = useCallback(() => {
    applyZoomButton(() => 1);
    setZoomMode("fit-page");
  }, [applyZoomButton, setZoomMode]);

  const onFitWidth = useCallback(() => {
    applyZoomButton(() => 1.5);
    setZoomMode("fit-width");
  }, [applyZoomButton, setZoomMode]);

  const onFitHeight = useCallback(() => {
    applyZoomButton(() => 1);
    setZoomMode("fit-height");
  }, [applyZoomButton, setZoomMode]);

  return {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  };
}
