"use client";

import { useEffect, memo, useRef, useState } from "react";
import { Page } from "react-pdf";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import {
  ADAPTIVE_DPR_THRESHOLD,
  PDF_DPI_FACTOR,
  pdfDevicePixelRatioForBaseScale,
  roundMetric,
} from "./pdf-render-math";
import type { RawPdfAnnotation } from "./pdf-imported-annotations";
import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";
import { usePdfImportedAnnotations } from "./use-pdf-imported-annotations";
import { useIsReadonly } from "./viewer-mode";
import {
  usePdfHighFidelityTiles,
  type PdfTileRenderablePage,
} from "./use-pdf-high-fidelity-tiles";
import { usePdfSharpPageBitmap } from "./use-pdf-sharp-page-bitmap";
import {
  getPdfBaseScaleLayout,
  getPdfBaseScaleMetrics,
  getPdfCssSizeFromOriginalSize,
} from "./pdf-base-scale-model";
import { PdfBaseScaleOverlays } from "./pdf-base-scale-overlays";

export {
  HIGH_FIDELITY_INTERACTION_IDLE_MS,
  VIEWER_INTERACTION_EVENT,
} from "./use-pdf-high-fidelity-tiles";

export const INITIAL_BASE_SCALE = 2;
export const SHIMMER_WIDTH_PX = 612;
export const SHIMMER_HEIGHT_PX = 792;
export const PRELOAD_ROOT_MARGIN_PX = 1600;

type PdfPageWithAnnotations = PdfTileRenderablePage & {
  originalWidth: number;
  originalHeight: number;
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

const ENABLE_PDF_DEBUG_LOGS = false;
const ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY = true;

export function PageShimmer({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  return (
    <div
      data-testid="pdf-page-shimmer"
      className="animate-pulse rounded bg-[var(--bg-elev-1)]"
      style={{ width, height }}
    />
  );
}

type BaseScalePageProps = {
  pageIndex: number;
  userScale: number;
  baseScale: number;
  shouldRender: boolean;
  floorId: string;
  /** Enables persisted imported-annotation edits; absent in tests. */
  walkthroughId?: string;
  activeTool: ToolId;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
};

// Renders a cheap retained react-pdf canvas, then composes sharper generated
// bitmaps and overlays above it. The outer shell owns the natural CSS page box;
// the inner shell owns the cheap raster box and scales it into that page box.
function BaseScalePage({
  pageIndex,
  userScale,
  baseScale,
  shouldRender,
  floorId,
  walkthroughId,
  activeTool,
  searchResults,
  activeSearchResultId,
}: BaseScalePageProps) {
  const isReadonly = useIsReadonly();
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Raster caps use raw 72-DPI PDF dimensions; layout uses CSS-pixel dimensions.
  const [originalSize, setOriginalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const pdfPageRef = useRef<PdfPageWithAnnotations | null>(null);
  const pageShellRef = useRef<HTMLDivElement | null>(null);
  const [isPageNearViewport, setIsPageNearViewport] = useState(false);

  const lastLoggedRasterScaleRef = useRef<number | null>(null);

  const lastLoggedDprRef = useRef<number | null>(null);
  const renderStartedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!shouldRender) return;
    const node = pageShellRef.current;
    if (!node) return;
    const root = node.closest('[data-testid="viewer-viewport"]') as
      | HTMLElement
      | null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsPageNearViewport(Boolean(entry?.isIntersecting));
      },
      { root, rootMargin: `${PRELOAD_ROOT_MARGIN_PX}px 0px`, threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldRender]);

  // Keep HiDPI at normal zoom, then drop DPR at high zoom so generated PDF
  // bitmaps stay below browser canvas limits.
  const dpr =
    typeof window !== "undefined"
      ? pdfDevicePixelRatioForBaseScale(baseScale, window.devicePixelRatio)
      : 1;
  const {
    safeRasterScale,
    cheapPageRasterScale,
    effectiveVisibleDpr,
    fullPageSharpRasterScale,
  } = getPdfBaseScaleMetrics({
    baseScale,
    devicePixelRatio: dpr,
    originalSize,
    naturalSize,
    initialBaseScale: INITIAL_BASE_SCALE,
  });
  const pageKey = `${floorId}:${pageIndex}`;
  const { sharpPageBitmap, settledRasterScale } = usePdfSharpPageBitmap({
    debugLogs: ENABLE_PDF_DEBUG_LOGS,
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
  });

  useEffect(() => {
    if (
      ENABLE_PDF_DEBUG_LOGS &&
      originalSize &&
      safeRasterScale < baseScale &&
      lastLoggedRasterScaleRef.current !== safeRasterScale
    ) {
      console.log("[zoom:rasterize-cap]", {
        pageIndex,
        pageBaseScale: baseScale,
        rasterScale: safeRasterScale,
        originalW: originalSize.width,
        originalH: originalSize.height,
        dpr,
      });
      lastLoggedRasterScaleRef.current = safeRasterScale;
    }
  }, [pageIndex, baseScale, safeRasterScale, originalSize, dpr]);

  useEffect(() => {
    if (
      ENABLE_PDF_DEBUG_LOGS &&
      lastLoggedDprRef.current !== dpr
    ) {
      console.log("[zoom:dpr]", {
        pageIndex,
        pageBaseScale: baseScale,
        dpr,
        threshold: ADAPTIVE_DPR_THRESHOLD,
      });
      lastLoggedDprRef.current = dpr;
    }
  }, [pageIndex, baseScale, dpr]);

  // Falls back to shimmer-sized layout until onLoadSuccess captures page size.
  const {
    outerWidth,
    outerHeight,
    renderWidth,
    renderHeight,
    ratio,
  } = getPdfBaseScaleLayout({
    naturalSize,
    userScale,
    cheapPageRasterScale,
    shimmerWidth: SHIMMER_WIDTH_PX,
    shimmerHeight: SHIMMER_HEIGHT_PX,
  });

  const {
    annotations: pdfAnnotations,
    selectedAnnotationIds: selectedPdfAnnotationIds,
    setSelectedAnnotationIds: setSelectedPdfAnnotationIds,
    loadAnnotations: loadPdfAnnotations,
    applyEditsLocal: applyPdfAnnotationEditsLocal,
  } = usePdfImportedAnnotations({
    floorId,
    pageIndex,
    pageKey,
    viewportScale: PDF_DPI_FACTOR,
    walkthroughId,
    editsEnabled:
      ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY && !isReadonly,
    debugLogs: ENABLE_PDF_DEBUG_LOGS,
  });

  const { handleEditsCommitted: commitPdfAnnotationEdits } =
    useImportedAnnotationEditActions({
      walkthroughId: isReadonly ? undefined : walkthroughId,
      floorId,
      pageIndex,
      applyEditsLocal: applyPdfAnnotationEditsLocal,
    });

  const { highFidelityTiles } = usePdfHighFidelityTiles({
    debugLogs: ENABLE_PDF_DEBUG_LOGS,
    shouldRender,
    originalSize,
    naturalSize,
    isPageNearViewport,
    floorId,
    pageIndex,
    pageKey,
    userScale,
    safeRasterScale,
    settledRasterScale,
    pageShellRef,
    pdfPageRef,
  });

  useEffect(() => {
    if (!shouldRender) return;
    if (!ENABLE_PDF_DEBUG_LOGS) return;
    renderStartedAtRef.current = performance.now();
    console.log("[pdf:page-render-start]", {
      floorId,
      pageIndex,
      pageKey,
      baseScale,
      rasterScale: cheapPageRasterScale,
      targetRasterScale: safeRasterScale,
      dpr: effectiveVisibleDpr,
      targetDpr: dpr,
      oldContentVisible: Boolean(
        pageShellRef.current?.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
      ),
    });
  }, [
    shouldRender,
    baseScale,
    dpr,
    floorId,
    pageIndex,
    pageKey,
    safeRasterScale,
    cheapPageRasterScale,
    effectiveVisibleDpr,
  ]);

  return (
    <div
      ref={pageShellRef}
      id={`pdf-page-${pageIndex}`}
      data-page-index={pageIndex}
      data-user-scale={roundMetric(userScale)}
      data-base-scale={roundMetric(baseScale)}
      data-settled-raster-scale={roundMetric(settledRasterScale)}
      data-page-key={pageKey}
      className="relative bg-white shadow-lg mx-auto"
      style={{
        width: outerWidth,
        height: outerHeight,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: renderWidth,
          height: renderHeight,
          position: "absolute",
          top: 0,
          left: 0,
          transform: `scale(${ratio})`,
          transformOrigin: "top left",
          // Keep base-raster scaling on the compositor during zoom settles.
          willChange: "transform",
        }}
      >
        {shouldRender ? (
          <Page
            pageNumber={pageIndex + 1}
            scale={cheapPageRasterScale * PDF_DPI_FACTOR}
            renderTextLayer={false}
            renderAnnotationLayer={false}
            onRenderError={(err) =>
              console.error("[zoom:render-error]", {
                floorId,
                pageIndex,
                pageKey,
                rasterScale: cheapPageRasterScale,
                targetRasterScale: safeRasterScale,
                dpr: effectiveVisibleDpr,
                targetDpr: dpr,
                err,
              })
            }
            devicePixelRatio={dpr}
            loading={
              naturalSize ? (
                <div
                  data-pdf-retained-loading
                  style={{ width: renderWidth, height: renderHeight }}
                />
              ) : (
                <PageShimmer
                  width={renderWidth}
                  height={renderHeight}
                />
              )
            }
            onRenderSuccess={() => {
              const startedAt = renderStartedAtRef.current;
              if (ENABLE_PDF_DEBUG_LOGS) {
                console.log("[pdf:page-render-success]", {
                  floorId,
                  pageIndex,
                  pageKey,
                  baseScale,
                  rasterScale: cheapPageRasterScale,
                  targetRasterScale: safeRasterScale,
                  dpr,
                  targetDpr: dpr,
                  renderMs:
                    startedAt === null
                      ? null
                      : Math.round((performance.now() - startedAt) * 10) / 10,
                });
              }
            }}
            onLoadSuccess={(p) => {
              const pageProxy = p as unknown as PdfPageWithAnnotations;
              pdfPageRef.current = pageProxy;
              if (ENABLE_PDF_DEBUG_LOGS && naturalSize === null) {
                console.log("[zoom:dpi]", { PDF_DPI_FACTOR });
              }
              setNaturalSize((prev) =>
                prev ??
                getPdfCssSizeFromOriginalSize({
                  originalWidth: p.originalWidth,
                  originalHeight: p.originalHeight,
                }),
              );
              setOriginalSize((prev) =>
                prev ?? {
                  width: p.originalWidth,
                  height: p.originalHeight,
                },
              );
              if (ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY) {
                void loadPdfAnnotations(pageProxy);
              }
            }}
          />
        ) : naturalSize ? (
          <div
            data-pdf-retained-loading
            style={{ width: renderWidth, height: renderHeight }}
          />
        ) : (
          <PageShimmer width={renderWidth} height={renderHeight} />
        )}
      </div>
      <PdfBaseScaleOverlays
        outerWidth={outerWidth}
        outerHeight={outerHeight}
        userScale={userScale}
        pageKey={pageKey}
        activeTool={activeTool}
        searchResults={searchResults}
        activeSearchResultId={activeSearchResultId}
        isPageNearViewport={isPageNearViewport}
        importedAnnotationOverlayEnabled={ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY}
        pdfAnnotations={pdfAnnotations}
        selectedPdfAnnotationIds={selectedPdfAnnotationIds}
        setSelectedPdfAnnotationIds={setSelectedPdfAnnotationIds}
        onCommitImportedAnnotationEdits={commitPdfAnnotationEdits}
        sharpPageBitmap={sharpPageBitmap}
        highFidelityTiles={highFidelityTiles}
        safeRasterScale={safeRasterScale}
      />
    </div>
  );
}

export const MemoBaseScalePage = memo(BaseScalePage);
