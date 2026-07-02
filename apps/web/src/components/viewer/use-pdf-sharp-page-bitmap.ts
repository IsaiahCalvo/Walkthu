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
  const settledRasterScale = Math.max(
    cheapPageRasterScale,
    sharpPageBitmap?.rasterScale ?? 0,
  );

  useEffect(() => {
    const canvas = sharpPageBitmap?.canvas;
    return () => {
      if (canvas) releasePdfRasterCanvas(canvas);
    };
  }, [sharpPageBitmap?.canvas]);

  // Sharp rasters are live canvas backing stores the browser cannot evict
  // (unlike the old compressed PNG blob + <img> decode), so each retained
  // bitmap pins up to MAX_FULL_PAGE_SHARP_BITMAP_PIXELS × 4 bytes. Drop the
  // bitmap as soon as the page leaves the near-viewport window: the retained
  // cheap raster keeps the page legible and the render effect below (gated on
  // the same flag) re-sharpens it on approach. Without this, scrolling a long
  // document pins one full-page canvas per visited page until unmount.
  useEffect(() => {
    if (isPageNearViewport) return;
    let canceled = false;
    queueMicrotask(() => {
      if (canceled) return;
      setSharpPageBitmap((prev) => (prev === null ? prev : null));
    });
    return () => {
      canceled = true;
    };
  }, [isPageNearViewport]);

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
      if (!ctx) return;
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

      const nextRenderTask = page.render({
        canvasContext: ctx,
        viewport: page.getViewport({
          scale: targetRasterScale * PDF_DPI_FACTOR,
        }),
        transform:
          targetDpr === 1 ? undefined : [targetDpr, 0, 0, targetDpr, 0, 0],
      });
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

      // Hand the rendered canvas straight to the overlay — no
      // toBlob/objectURL/<img>-decode round-trip between raster and paint.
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
          ? pageEl.getBoundingClientRect().width / naturalWidth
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

      swapOldContentVisibleRef.current = oldContentVisible;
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
    return () => {
      fullPageRenderGenerationRef.current += 1;
    };
  }, []);

  return { sharpPageBitmap, settledRasterScale };
}
