import { unturnedScreenSize, viewRotationOf } from "./page-view-rotation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { enqueuePdfRender } from "./pdf-render-queue";
import {
  releasePdfRasterCanvas,
  stylePdfRasterCanvasForOverlay,
} from "./pdf-high-fidelity-tiles-lifecycle";
import {
  MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
  PDF_DPI_FACTOR,
  qualityLabel,
  roundMetric,
} from "./pdf-render-math";
import type { PdfTileRenderablePage } from "./use-pdf-high-fidelity-tiles";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import { PDF_ANNOTATION_MODE_DISABLE } from "./pdf-imported-annotation-rendering";

export type SharpPageBitmap = {
  rasterScale: number;
  dpr: number;
  bitmapWidth: number;
  bitmapHeight: number;
  canvas: HTMLCanvasElement;
};

type PdfPageSize = {
  width: number;
  height: number;
};

const FULL_PAGE_RENDER_SLOW_MS = 6000;
const SCALE_EPSILON = 0.01;
type PdfRenderTask = ReturnType<PdfTileRenderablePage["render"]>;

export function usePdfSharpPageBitmap<TPage extends PdfTileRenderablePage>({
  debugLogs = false,
  shouldRender,
  originalSize,
  naturalSize,
  isPageNearViewport,
  floorId,
  pageIndex,
  pageKey,
  baseScale,
  dpr,
  fullPageSharpRasterScale,
  cheapPageRasterScale,
  pageShellRef,
  pdfPageRef,
}: {
  debugLogs?: boolean;
  shouldRender: boolean;
  originalSize: PdfPageSize | null;
  naturalSize: PdfPageSize | null;
  isPageNearViewport: boolean;
  floorId: string;
  pageIndex: number;
  pageKey: string;
  baseScale: number;
  dpr: number;
  fullPageSharpRasterScale: number;
  cheapPageRasterScale: number;
  pageShellRef: RefObject<HTMLElement | null>;
  pdfPageRef: RefObject<TPage | null>;
}) {
  const [sharpPageBitmap, setSharpPageBitmap] =
    useState<SharpPageBitmap | null>(null);
  const fullPageRenderGenerationRef = useRef(0);
  const swapOldContentVisibleRef = useRef(false);
  const isMountedRef = useRef(true);
  const latestCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const settledRasterScale = Math.max(
    cheapPageRasterScale,
    sharpPageBitmap?.rasterScale ?? 0,
  );
  const settledRasterDpr =
    sharpPageBitmap && sharpPageBitmap.rasterScale >= cheapPageRasterScale
      ? sharpPageBitmap.dpr
      : dpr;

  useEffect(() => {
    const canvas = sharpPageBitmap?.canvas;
    latestCanvasRef.current = canvas ?? null;
    return () => {
      if (canvas) {
        releasePdfRasterCanvas(canvas);
        if (latestCanvasRef.current === canvas) {
          latestCanvasRef.current = null;
        }
      }
    };
  }, [sharpPageBitmap?.canvas]);

  // Live canvas backing stores are not browser-evictable like compressed blob
  // images. Release the sharp bitmap as soon as its page leaves the render
  // window; the retained base canvas stays visible and re-sharpens on return.
  useEffect(() => {
    if (shouldRender && isPageNearViewport) return;
    let canceled = false;
    queueMicrotask(() => {
      if (canceled) return;
      setSharpPageBitmap((previous) =>
        previous === null ? previous : null,
      );
    });
    return () => {
      canceled = true;
    };
  }, [isPageNearViewport, shouldRender]);

  useEffect(() => {
    if (!shouldRender || !isPageNearViewport || !originalSize || !naturalSize) {
      return;
    }
    if (fullPageSharpRasterScale <= settledRasterScale + SCALE_EPSILON) return;

    let disposed = false;
    let renderTask: PdfRenderTask | null = null;
    let queuedRender: ReturnType<typeof enqueuePdfRender> | null = null;
    let budgetTimer: number | null = null;
    let timedOut = false;
    const generation = ++fullPageRenderGenerationRef.current;
    const targetRasterScale = fullPageSharpRasterScale;
    const targetDpr = dpr;
    const naturalWidth = naturalSize.width;
    const naturalHeight = naturalSize.height;
    const bitmapWidth = Math.ceil(naturalWidth * targetRasterScale * targetDpr);
    const bitmapHeight = Math.ceil(
      naturalHeight * targetRasterScale * targetDpr,
    );
    const bitmapPixels = bitmapWidth * bitmapHeight;
    const startedAt = performance.now();
    const oldContentVisible = Boolean(
      pageShellRef.current?.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
    );

    const skipReason =
      bitmapPixels > MAX_FULL_PAGE_SHARP_BITMAP_PIXELS
        ? "full-page-render-too-large"
        : null;

    if (skipReason) {
      if (debugLogs) {
        console.log("[pdf:sharp-render-skipped]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          bitmapWidth,
          bitmapHeight,
          bitmapPixels,
          maxBitmapPixels: MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
          reason: skipReason,
          oldContentVisible,
        });
      }
      return;
    }

    if (debugLogs) {
      console.log("[pdf:sharp-render-start]", {
        floorId,
        pageIndex,
        pageKey,
        fromRasterScale: settledRasterScale,
        targetRasterScale,
        dpr: targetDpr,
        oldContentVisible,
      });
    }

    async function renderSharpPage() {
      const page = pdfPageRef.current;
      if (!page || disposed) return;

      const canvas = document.createElement("canvas");
      canvas.width = bitmapWidth;
      canvas.height = bitmapHeight;
      stylePdfRasterCanvasForOverlay(canvas);
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        releasePdfRasterCanvas(canvas);
        return;
      }
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, bitmapWidth, bitmapHeight);

      budgetTimer = window.setTimeout(() => {
        timedOut = true;
        try {
          renderTask?.cancel();
        } catch {
          // Ignore timeout cancellation.
        }
        if (debugLogs) {
          console.log("[pdf:sharp-render-timeout]", {
            floorId,
            pageIndex,
            pageKey,
            targetRasterScale,
            dpr: targetDpr,
            budgetMs: FULL_PAGE_RENDER_SLOW_MS,
            oldContentVisible,
          });
        }
      }, FULL_PAGE_RENDER_SLOW_MS);

      let nextRenderTask: PdfRenderTask;
      try {
        nextRenderTask = page.render({
          annotationMode: PDF_ANNOTATION_MODE_DISABLE,
          canvas,
          canvasContext: ctx,
          viewport: page.getViewport({
            scale: targetRasterScale * PDF_DPI_FACTOR,
          }),
          transform:
            targetDpr === 1 ? undefined : [targetDpr, 0, 0, targetDpr, 0, 0],
        });
      } catch (err) {
        if (budgetTimer !== null) window.clearTimeout(budgetTimer);
        releasePdfRasterCanvas(canvas);
        console.warn("[pdf:sharp-render-failed]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          err,
          oldContentVisible,
        });
        return;
      }
      renderTask = nextRenderTask;

      try {
        await nextRenderTask.promise;
      } catch (err) {
        if (budgetTimer !== null) window.clearTimeout(budgetTimer);
        releasePdfRasterCanvas(canvas);
        if (
          timedOut ||
          disposed ||
          generation !== fullPageRenderGenerationRef.current
        ) {
          console.log("[pdf:render-stale]", {
            kind: "full-page",
            floorId,
            pageIndex,
            pageKey,
            timedOut,
            canceled: true,
          });
          return;
        }
        console.warn("[pdf:sharp-render-failed]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          err,
          oldContentVisible,
        });
        return;
      }
      if (budgetTimer !== null) window.clearTimeout(budgetTimer);
      if (
        disposed ||
        timedOut ||
        generation !== fullPageRenderGenerationRef.current
      ) {
        releasePdfRasterCanvas(canvas);
        console.log("[pdf:render-stale]", {
          kind: "full-page",
          floorId,
          pageIndex,
          pageKey,
          timedOut,
          canceled: true,
        });
        return;
      }

      const renderMs = Math.round((performance.now() - startedAt) * 10) / 10;
      const nextBitmap: SharpPageBitmap = {
        rasterScale: targetRasterScale,
        dpr: targetDpr,
        bitmapWidth,
        bitmapHeight,
        canvas,
      };
      const pageEl = pageShellRef.current;
      const displayedScale =
        pageEl && naturalWidth > 0
          ? unturnedScreenSize(pageEl.getBoundingClientRect(), viewRotationOf(pageEl)).width /
            naturalWidth
          : baseScale;
      const bestRasterScale = Math.max(targetRasterScale, cheapPageRasterScale);
      const qualityRatio =
        displayedScale > 0 ? bestRasterScale / displayedScale : 1;
      recordViewerPerfEvent("pdf-fidelity", {
        stage: "full-page-complete",
        floorId,
        pageIndex,
        pageKey,
        percentZoom: Math.round(displayedScale * 100),
        displayedScale: roundMetric(displayedScale),
        bestRasterScale: roundMetric(bestRasterScale),
        targetRasterScale: roundMetric(targetRasterScale),
        dpr: targetDpr,
        qualityRatio: roundMetric(qualityRatio),
        qualityLabel: qualityLabel(qualityRatio),
        bitmapWidth,
        bitmapHeight,
        renderMs,
      });

      if (debugLogs) {
        console.log("[pdf:sharp-render-complete]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          bitmapWidth,
          bitmapHeight,
          renderMs,
          slow: renderMs > FULL_PAGE_RENDER_SLOW_MS,
          oldContentVisible,
        });
        console.log("[pdf:sharp-swap-start]", {
          floorId,
          pageIndex,
          pageKey,
          fromRasterScale: settledRasterScale,
          targetRasterScale,
          oldContentVisible,
        });
      }

      if (!isMountedRef.current) {
        releasePdfRasterCanvas(canvas);
        return;
      }
      swapOldContentVisibleRef.current = oldContentVisible;
      latestCanvasRef.current = canvas;
      setSharpPageBitmap(nextBitmap);
      if (debugLogs) {
        console.log("[pdf:sharp-swap-complete]", {
          floorId,
          pageIndex,
          pageKey,
          rasterScale: targetRasterScale,
          dpr: targetDpr,
          oldContentStayedVisible: oldContentVisible,
          visibleReactPdfRasterScale: cheapPageRasterScale,
        });
      }
    }

    queuedRender = enqueuePdfRender(`full-page:${pageKey}`, renderSharpPage);

    return () => {
      disposed = true;
      if (budgetTimer !== null) window.clearTimeout(budgetTimer);
      queuedRender?.cancel("full-page-effect-cleanup");
      try {
        renderTask?.cancel();
      } catch {
        // Ignore stale full-page render cancellation.
      }
    };
  }, [
    debugLogs,
    dpr,
    floorId,
    naturalSize,
    originalSize,
    pageIndex,
    pageKey,
    fullPageSharpRasterScale,
    isPageNearViewport,
    shouldRender,
    baseScale,
    settledRasterScale,
    cheapPageRasterScale,
    pageShellRef,
    pdfPageRef,
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      fullPageRenderGenerationRef.current += 1;
      if (latestCanvasRef.current) {
        releasePdfRasterCanvas(latestCanvasRef.current);
        latestCanvasRef.current = null;
      }
    };
  }, []);

  return { sharpPageBitmap, settledRasterScale, settledRasterDpr };
}
