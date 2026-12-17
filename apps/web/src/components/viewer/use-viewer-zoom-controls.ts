"use client";

import { getNavigationLayerSize } from "./viewer-dom-navigation";
import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import { createTransformGlider, prefersReducedMotion, type TransformGlider } from "./transform-glide";
import { isPhoneWidth } from "./use-phone-width";
import type { ZoomMode } from "./zoom-controls";
import type { FitMode } from "./zoom-controls-model";
import { FIT_MARGIN_PX, findFitPageRect, fitTransformForPage } from "./viewer-fit";
import { clampToZoomLimits, readZoomLimits } from "./viewer-zoom-limits";
import {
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

/** Survey's phone steps by exactly the desktop's 1.25x per tap; Walkthru's desk keeps 1.2x. */
export const PHONE_ZOOM_STEP = 1.25;
export const DESK_ZOOM_STEP = 1.2;

export function zoomStepFactor(phone = isPhoneWidth()): number {
  return phone ? PHONE_ZOOM_STEP : DESK_ZOOM_STEP;
}

/** The view glides on a phone, unless the person asked for less motion. */
export function phoneGlideOn(): boolean {
  return isPhoneWidth() && !prefersReducedMotion();
}

/**
 * A zoom button, a zoom key or a fit glides there on the desk too, as
 * Survey's does (PDFViewer.jsx zoomIn: setScale(next, { animate: true }),
 * zoomGlide.js 220 ms ease out; KAL-953). Reduce motion lands at once.
 */
export function zoomGlideOn(): boolean {
  return !prefersReducedMotion();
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
  // The view glides to each step and fit, as Survey's does on the phone and
  // the desk (transform-glide.ts).
  const liveRef = useRef(applyLiveTransform);
  useEffect(() => {
    liveRef.current = applyLiveTransform;
  }, [applyLiveTransform]);
  const gliderRef = useRef<TransformGlider | null>(null);
  const glider = useCallback(() => {
    gliderRef.current ??= createTransformGlider({
      read: () => transformRef.current,
      write: (next, final) => liveRef.current(next, final ? { immediate: true } : undefined),
    });
    return gliderRef.current;
  }, [transformRef]);
  useEffect(() => () => gliderRef.current?.cancel(), []);

  const applyZoomButton = useCallback(
    (computeNext: (oldScale: number) => number) => {
      const glideOn = zoomGlideOn();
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

      // A press during a glide steps on from where the glide is going.
      const prev = (glideOn ? glider().target() : null) ?? transformRef.current;
      // Survey's limits for this page and device (viewer-zoom-limits.ts).
      const wanted = computeNext(prev.scale);
      const newScale = clampToZoomLimits(
        wanted,
        readZoomLimits(viewport, zoomLayerRef?.current),
      );
      if (newScale === prev.scale) return;
      // A view already past a limit (an old saved view) never steps the
      // wrong way: Zoom out below the floor does nothing, not a jump in.
      if ((wanted < prev.scale) !== (newScale < prev.scale)) return;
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
      if (glideOn) glider().glideTo(next);
      else applyLiveTransform(next, { immediate: true });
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
      glider,
      layerNaturalRef,
      notifyViewerInteraction,
      transformRef,
      viewportRef,
      zoomLayerRef,
      zoomPerfRef,
    ],
  );

  const onZoomIn = useCallback(() => {
    applyZoomButton((scale) => scale * zoomStepFactor());
    setZoomMode("custom");
  }, [applyZoomButton, setZoomMode]);

  const onZoomOut = useCallback(() => {
    applyZoomButton((scale) => scale / zoomStepFactor());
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
        if (zoomGlideOn()) glider().glideTo(next);
        else applyLiveTransform(next, { immediate: true });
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
      glider,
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
