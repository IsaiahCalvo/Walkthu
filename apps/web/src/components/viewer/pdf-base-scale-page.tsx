"use client";

import { useCallback, useEffect, memo, useRef, useState } from "react";
import { Page } from "react-pdf";
import {usePdfTextSelectionCapture} from "./text-markup/use-pdf-text-selection";
import {TextMarkupLinks} from "./text-markup/text-markup-links";
import PdfjsTextLayer from "./survey/components/PdfjsTextLayer";
import { surveyPdfPageAdapter, type SurveyPdfCacheDocument } from "./survey-pdf-page-adapter";
import { usePageOrderDisplay } from "./page-order-display";
import {PageViewFrame} from "./page-view-frame";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import {
  ADAPTIVE_DPR_THRESHOLD,
  PDF_DPI_FACTOR,
  pdfDevicePixelRatioForBaseScale,
  roundMetric,
} from "./pdf-render-math";
import type { RawPdfAnnotation } from "./pdf-imported-annotations";
import { usePdfImportedAnnotations } from "./use-pdf-imported-annotations";
import {
  usePdfHighFidelityTiles,
  type PdfTileRenderablePage,
} from "./use-pdf-high-fidelity-tiles";
import { usePdfSharpPageBitmap } from "./use-pdf-sharp-page-bitmap";
import {
  getPdfBaseScaleLayout,
  getPdfBaseScaleMetrics,
  getPdfCssSizeFromOriginalSize,
  getPdfPageColumnAlignment,
  type PdfPageSize,
} from "./pdf-base-scale-model";
import { PdfBaseScaleOverlays } from "./pdf-base-scale-overlays";
import {
  PdfAnnotationSuppressedCanvas,
  type PdfAnnotationSuppressedCanvasPage,
} from "./pdf-imported-annotation-canvas";
import {
  isControlledImportedPdfAnnotation,
  type PdfAnnotationAppearancePage,
} from "./pdf-imported-annotation-rendering";
import { normalizePdfPageRotation } from "./pdf-page-pin-rotation";
import type { PageRotation } from "@walkthrough/shared";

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

function nativePdfAnnotationsOnly({
  annotations,
}: {
  annotations: RawPdfAnnotation[];
}) {
  return annotations.filter(
    (annotation) => !isControlledImportedPdfAnnotation(annotation.subtype),
  );
}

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
  cacheDocument?: SurveyPdfCacheDocument | null;
  pageIndex: number;
  sourcePageIndex?: number;
  blank?: boolean;
  userScale: number;
  baseScale: number;
  shouldRender: boolean;
  floorId: string;
  assetId: string;
  activeTool: ToolId;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  layoutSize: PdfPageSize | null;
  documentColumnWidth: number;
  onPageLoadSuccess?: (pageIndex: number, naturalSize: PdfPageSize) => void;
  onPageRenderSuccess?: (pageIndex: number) => void;
};

// Renders a cheap retained react-pdf canvas, then composes sharper generated
// bitmaps and overlays above it. The outer shell owns the natural CSS page box;
// the inner shell owns the cheap raster box and scales it into that page box.
function BaseScalePage({
  cacheDocument,
  pageIndex,
  sourcePageIndex=pageIndex,
  blank=false,
  userScale,
  baseScale,
  shouldRender:requestedRender,
  floorId,
  assetId,
  activeTool,
  searchResults,
  activeSearchResultId,
  layoutSize,
  documentColumnWidth,
  onPageLoadSuccess,
  onPageRenderSuccess,
}: BaseScalePageProps) {
  const pagePositions = usePageOrderDisplay();
  const [textDocument, setTextDocument] = useState<ReturnType<typeof surveyPdfPageAdapter> | null>(null);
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
  usePdfTextSelectionCapture(pageShellRef, activeTool);
  const [isPageNearViewport, setIsPageNearViewport] = useState(false);
  const virtual=sourcePageIndex!==pageIndex;
  const shouldRender=virtual?isPageNearViewport:requestedRender;
  const [hasBaseCanvasRendered, setHasBaseCanvasRendered] = useState(false);
  const [nativeAnnotationsReady, setNativeAnnotationsReady] = useState(false);
  const [pageRotation, setPageRotation] = useState<PageRotation>(0);

  const lastLoggedRasterScaleRef = useRef<number | null>(null);

  const lastLoggedDprRef = useRef<number | null>(null);
  const renderStartedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!requestedRender && !virtual) return;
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
  }, [requestedRender,virtual]);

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
    isPageNearViewport: hasBaseCanvasRendered && isPageNearViewport,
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
    naturalSize: naturalSize ?? layoutSize,
    userScale,
    cheapPageRasterScale,
    shimmerWidth: SHIMMER_WIDTH_PX,
    shimmerHeight: SHIMMER_HEIGHT_PX,
  });
  const pageColumnAlignment = getPdfPageColumnAlignment({
    columnWidth: documentColumnWidth,
    pageWidth: outerWidth,
  });
  const retainAnnotationAppearances =
    shouldRender && isPageNearViewport;

  const {
    ready: importedAnnotationsReady,
    annotations: pdfAnnotations,
    annotationAppearances,
    unsupportedAppearanceIds,
    selectedAnnotationId: selectedPdfAnnotationId,
    selectedAnnotationIds: selectedPdfAnnotationIds,
    setAnnotations: setPdfAnnotations,
    setSelectedAnnotationIds: setSelectedPdfAnnotationIds,
    loadAnnotationAppearances: loadPdfAnnotationAppearances,
  } = usePdfImportedAnnotations({
    cacheDocument,sourcePageIndex,
    floorId,
    pageIndex,
    pageKey,
    viewportScale: PDF_DPI_FACTOR,
    retainAnnotationAppearances,
    debugLogs: ENABLE_PDF_DEBUG_LOGS,
  });

  const { highFidelityTiles } = usePdfHighFidelityTiles({
    debugLogs: ENABLE_PDF_DEBUG_LOGS,
    shouldRender,
    originalSize,
    naturalSize,
    isPageNearViewport: hasBaseCanvasRendered && isPageNearViewport,
    floorId,
    pageIndex,
    pageKey,
    userScale,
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

  useEffect(() => {
    if (!retainAnnotationAppearances) return;
    const page = pdfPageRef.current;
    if (!page) return;
    void loadPdfAnnotationAppearances(
      page as unknown as PdfPageWithAnnotations & PdfAnnotationAppearancePage,
    );
  }, [
    retainAnnotationAppearances,
    loadPdfAnnotationAppearances,
    textDocument,
  ]);

  const handlePageRenderError = useCallback(
    (err: unknown) =>
      console.error("[zoom:render-error]", {
        floorId,
        pageIndex,
        pageKey,
        rasterScale: cheapPageRasterScale,
        targetRasterScale: safeRasterScale,
        dpr: effectiveVisibleDpr,
        targetDpr: dpr,
        err,
      }),
    [
      cheapPageRasterScale,
      dpr,
      effectiveVisibleDpr,
      floorId,
      pageIndex,
      pageKey,
      safeRasterScale,
    ],
  );

  const handlePageRenderSuccess = useCallback(() => {
    setHasBaseCanvasRendered(true);
    onPageRenderSuccess?.(pageIndex);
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
  }, [
    baseScale,
    cheapPageRasterScale,
    dpr,
    floorId,
    onPageRenderSuccess,
    pageIndex,
    pageKey,
    safeRasterScale,
  ]);

  return (
    <PageViewFrame
      ref={pageShellRef}
      pageKey={pageKey}
      assetId={assetId}
      width={outerWidth}
      height={outerHeight}
      frameTransform={pageColumnAlignment.transform}
      id={`pdf-page-${pageIndex}`}
      data-page-index={pageIndex}
      data-pdf-page-painted={hasBaseCanvasRendered ? "true" : "false"}
      data-pdf-page-ready={blank || (hasBaseCanvasRendered && importedAnnotationsReady && nativeAnnotationsReady) ? "true" : "false"}
      data-user-scale={roundMetric(userScale)}
      data-base-scale={roundMetric(baseScale)}
      data-settled-raster-scale={roundMetric(settledRasterScale)}
      data-page-key={pageKey}
      data-page-rotation={pageRotation}
      data-pdf-asset-id={assetId}
      data-pdf-page-inline-offset={pagePositions ? 0 : pageColumnAlignment.inlineOffset}
      className="survey-pdfjs-page-div relative bg-white shadow-lg"
      style={{"--survey-page-scale":PDF_DPI_FACTOR} as import("react").CSSProperties}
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
        {blank ? <div style={{width:renderWidth,height:renderHeight,background:"white"}}/> : shouldRender ? (
          <Page
            pageNumber={sourcePageIndex + 1}
            scale={cheapPageRasterScale * PDF_DPI_FACTOR}
            renderMode="none"
            renderTextLayer={false}
            // Survey mounts native controls alongside the raster. Keep both
            // behind the opening cover rather than starting forms after paint.
            renderAnnotationLayer
            renderForms
            filterAnnotations={nativePdfAnnotationsOnly}
            onRenderError={handlePageRenderError}
            onRenderAnnotationLayerSuccess={() => setNativeAnnotationsReady(true)}
            onRenderAnnotationLayerError={() => setNativeAnnotationsReady(true)}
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
            onRenderSuccess={handlePageRenderSuccess}
            onLoadSuccess={(p) => {
              const pageProxy = p as unknown as PdfPageWithAnnotations;
              const nextNaturalSize = getPdfCssSizeFromOriginalSize({
                originalWidth: p.originalWidth,
                originalHeight: p.originalHeight,
              });
              pdfPageRef.current = pageProxy;
              setTextDocument(surveyPdfPageAdapter(p as unknown as PdfAnnotationSuppressedCanvasPage));
              setPageRotation(normalizePdfPageRotation(p.rotate));
              if (ENABLE_PDF_DEBUG_LOGS && naturalSize === null) {
                console.log("[zoom:dpi]", { PDF_DPI_FACTOR });
              }
              setNaturalSize((prev) => prev ?? nextNaturalSize);
              setOriginalSize((prev) =>
                prev ?? {
                  width: p.originalWidth,
                  height: p.originalHeight,
                },
              );
              if(!virtual)onPageLoadSuccess?.(pageIndex, nextNaturalSize);
            }}
          >
            {({ page }) => (
              <PdfAnnotationSuppressedCanvas
                cacheDocument={cacheDocument}
                sourcePageIndex={sourcePageIndex}
                page={page as unknown as PdfAnnotationSuppressedCanvasPage}
                scale={cheapPageRasterScale * PDF_DPI_FACTOR}
                devicePixelRatio={dpr}
                onRenderSuccess={handlePageRenderSuccess}
                onRenderError={handlePageRenderError}
              />
            )}
          </Page>
        ) : naturalSize ? (
          <div
            data-pdf-retained-loading
            style={{ width: renderWidth, height: renderHeight }}
          />
        ) : (
          <PageShimmer width={renderWidth} height={renderHeight} />
        )}
      </div>
      {shouldRender && !blank && textDocument ? (
        <div data-pdf-text-selection-layer="" className={activeTool === "text-select" ? "pointer-events-none absolute inset-0 z-[35]" : "pointer-events-none absolute inset-0 z-[10]"}>
          <PdfjsTextLayer pdf={textDocument} pageNumber={1} scale={PDF_DPI_FACTOR}
            interactive={activeTool === "text-select"} panHover={activeTool === "pan"}/>
        </div>
      ):null}
      {blank ? <div className="pdfjsTextLayer" data-ready="true" /> : null}
      <TextMarkupLinks floorId={floorId} pageIndex={pageIndex} activeTool={activeTool} imported={pdfAnnotations} width={naturalSize?.width??outerWidth/userScale} height={naturalSize?.height??outerHeight/userScale}/>
      <PdfBaseScaleOverlays
        outerWidth={outerWidth}
        outerHeight={outerHeight}
        userScale={userScale}
        pageKey={pageKey}
        activeTool={activeTool}
        searchResults={searchResults}
        activeSearchResultId={activeSearchResultId}
        isPageNearViewport={isPageNearViewport}
        importedAnnotationOverlayEnabled={!blank&&ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY}
        pdfAnnotations={pdfAnnotations}
        annotationAppearances={annotationAppearances}
        unsupportedAppearanceIds={unsupportedAppearanceIds}
        selectedPdfAnnotationId={selectedPdfAnnotationId}
        selectedPdfAnnotationIds={selectedPdfAnnotationIds}
        setSelectedPdfAnnotationIds={setSelectedPdfAnnotationIds}
        setPdfAnnotations={setPdfAnnotations}
        sharpPageBitmap={sharpPageBitmap}
        highFidelityTiles={highFidelityTiles}
        fullPageRasterScale={settledRasterScale}
      />
    </PageViewFrame>
  );
}

export const MemoBaseScalePage = memo(BaseScalePage);
