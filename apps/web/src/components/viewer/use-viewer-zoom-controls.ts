"use client";

import { getNavigationLayerSize } from "./viewer-dom-navigation";
import {
  useCallback,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import type { ZoomMode } from "./zoom-controls";
import type { FitMode } from "./zoom-controls-model";
import { FIT_MARGIN_PX, findFitPageRect, fitTransformForPage } from "./viewer-fit";
import {
  MAX_SCALE,
  MIN_SCALE,
  clamp,
  clampTransform,
  phoneTopInset,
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
  zoomLayerRef?: RefObject<HTMLDivElement | null>;
  activePageKey?: string | null;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  zoomPerfRef: MutableRefObject<ViewerZoomPerfSample>;
  applyLiveTransform: (
    next: ViewerTransform,
    options?: { immediate?: boolean },
  ) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
  debugLogs?: boolean;
};

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function useViewerZoomControls({
  viewportRef,
  zoomLayerRef,
  activePageKey = null,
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
      let cy = ch / 2;
      if (activePageKey && zoomLayerRef?.current) {
        const pages = zoomLayerRef.current.querySelectorAll<HTMLElement>("[data-page-key]");
        let activePageEl: HTMLElement | null = null;
        for (const candidate of pages) {
          if (candidate.dataset.pageKey === activePageKey) {
            activePageEl = candidate;
            break;
          }
        }
        if (activePageEl) {
          const vpRect = viewport.getBoundingClientRect();
          const pageRect = activePageEl.getBoundingClientRect();
          const visTop = Math.max(pageRect.top, vpRect.top);
          const visBottom = Math.min(pageRect.bottom, vpRect.bottom);
          if (visBottom > visTop && vpRect.height > 0) {
            cy = (visTop + visBottom) / 2 - vpRect.top;
          }
        }
      }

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
      const next = clampTransform(raw, cw, ch, lw, lh, 0, phoneTopInset(cw));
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
      applyLiveTransform(next, { immediate: true });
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
      activePageKey,
      applyLiveTransform,
      debugLogs,
      layerNaturalRef,
      notifyViewerInteraction,
      transformRef,
      viewportRef,
      zoomLayerRef,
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

  // Fit the current page to the viewer, like Survey's Fit page / width /
  // height. Falls back to 100% when no page has been laid out yet.
  const applyFit = useCallback(
    (mode: FitMode) => {
      const viewport = viewportRef.current;
      const layer = zoomLayerRef?.current ?? null;
      const prev = transformRef.current;
      if (layer) layerNaturalRef.current = getNavigationLayerSize(layer, layerNaturalRef.current);
      const pageRect =
        viewport && layer
          ? findFitPageRect(viewport, layer, prev.scale, activePageKey)
          : null;
      const next =
        viewport && pageRect
          ? fitTransformForPage(
              mode,
              { w: viewport.clientWidth, h: viewport.clientHeight },
              layerNaturalRef.current,
              pageRect,
              FIT_MARGIN_PX,
              phoneTopInset(viewport.clientWidth),
            )
          : null;
      if (!next) {
        applyZoomButton(() => 1);
      } else {
        notifyViewerInteraction();
        applyLiveTransform(next, { immediate: true });
        recordViewerPerfEvent("zoom", {
          source: mode,
          percentZoom: Math.round(next.scale * 100),
          scale: roundMetric(next.scale),
          previousScale: roundMetric(prev.scale),
        });
      }
      setZoomMode(mode);
    },
    [
      activePageKey,
      applyLiveTransform,
      applyZoomButton,
      layerNaturalRef,
      notifyViewerInteraction,
      setZoomMode,
      transformRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  const onFitPage = useCallback(() => applyFit("fit-page"), [applyFit]);
  const onFitWidth = useCallback(() => applyFit("fit-width"), [applyFit]);
  const onFitHeight = useCallback(() => applyFit("fit-height"), [applyFit]);

  return {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  };
}
