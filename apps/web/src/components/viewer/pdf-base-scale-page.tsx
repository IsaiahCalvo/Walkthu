"use client";

import { PageUnavailable } from "./page-unavailable";
import { useCallback, useEffect, memo, useRef, useState, type CSSProperties } from "react";
import { Page } from "react-pdf";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { useSelectionMode } from "./selection/selection-mode";
import { useTextDragRepair } from "@/vendor/survey-selection/useTextDragRepair";
import { pageOrderStyle, pageViewRotation, usePageOrderDisplay } from "./page-order-display";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import {
  ADAPTIVE_DPR_THRESHOLD,
  PDF_DPI_FACTOR,
  pdfDevicePixelRatioForBaseScale,
  roundMetric,
} from "./pdf-render-math";
import { asReadOnlyPdfWidget, type RawPdfAnnotation } from "./pdf-imported-annotations";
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
import { registerTextPage } from "./text-highlight/page-text-registry";
import { usePdfPagePreview } from "./use-pdf-page-preview";
import type { PdfDeviceCacheKey } from "@/lib/device-cache/pdf-byte-cache";
import "./paper-overlays.css";
import "./thin-lines.css";

export const INITIAL_BASE_SCALE = 2;
export const SHIMMER_WIDTH_PX = 612;
export const SHIMMER_HEIGHT_PX = 792;
export const PRELOAD_ROOT_MARGIN_PX = 1600;

// Load the browser-only pdf.js text code when someone first selects PDF text.
const TextLayer = dynamic(() => import("react-pdf/dist/Page/TextLayer.js"), { ssr: false });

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
  ).map(asReadOnlyPdfWidget);
}

const ENABLE_PDF_DEBUG_LOGS = false;
const ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY = true;

/**
 * A page not drawn yet (Survey's page div before it mounts, KAL-850): plain
 * white paper in the page's place, still, with no pulse or rounded corners.
 */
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
      data-pdf-page-paper="true"
      style={{ width, height, background: "#fff" }}
    />
  );
}

/**
 * A file still opening (Survey's QuietLoading, KAL-850) draws no fake page:
 * the box only holds the room, and the viewer's thin opening bar shows above.
 */
export function OpeningPlaceholder({
  width,
  height,
  testId = "pdf-page-shimmer",
}: {
  width: number;
  height: number;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      data-opening-placeholder="true"
      aria-hidden="true"
      style={{ width, height }}
    />
  );
}

type BaseScalePageProps = {
  pageIndex: number;
  /**
   * For a copied page (Survey's Copy page): the file page it draws. The copy
   * keeps its own page index for nodes and marks, and stays out of the
   * file-page window and size reports, which only know file pages.
   */
  copyOf?: number;
  userScale: number;
  baseScale: number;
  shouldRender: boolean;
  floorId: string;
  assetId: string;
  deviceCacheKey?: PdfDeviceCacheKey | null;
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
  pageIndex,
  copyOf,
  userScale,
  baseScale,
  shouldRender,
  floorId,
  assetId,
  deviceCacheKey = null,
  activeTool,
  searchResults,
  activeSearchResultId,
  layoutSize,
  documentColumnWidth,
  onPageLoadSuccess,
  onPageRenderSuccess,
}: BaseScalePageProps) {
  const { textSelect, owner } = useSelectionMode();
  const [textHost, setTextHost] = useState<HTMLDivElement | null>(null);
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
  const [hasBaseCanvasRendered, setHasBaseCanvasRendered] = useState(false);
  // A page that leaves the render window loses its canvas; it has not drawn
  // again until its next render succeeds.
  const [renderedWhileMounted, setRenderedWhileMounted] = useState(shouldRender);
  if (renderedWhileMounted !== shouldRender) {
    setRenderedWhileMounted(shouldRender);
    if (!shouldRender) setHasBaseCanvasRendered(false);
  }
  const [pageRotation, setPageRotation] = useState<PageRotation>(0);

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
  const windowDpr = typeof window !== "undefined" ? window.devicePixelRatio : 1;
  const dpr = pdfDevicePixelRatioForBaseScale(baseScale, windowDpr);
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
    layoutSize,
    initialBaseScale: INITIAL_BASE_SCALE,
    budgetDevicePixelRatio: pdfDevicePixelRatioForBaseScale(0, windowDpr),
  });
  const pageKey = `${floorId}:${pageIndex}`;
  const pagePreview = usePdfPagePreview({
    deviceKey: deviceCacheKey,
    fallbackKey: `${floorId}:${assetId}`,
    pageIndex: copyOf ?? pageIndex,
    pageShellRef,
    drawn: shouldRender && hasBaseCanvasRendered,
    originalSize,
  });
  // Pages unload when they scroll far away; their text goes with them.
  useEffect(() => () => registerTextPage(pageKey, null), [pageKey]);
  const { sharpPageBitmap, settledRasterScale, settledRasterDpr } =
    usePdfSharpPageBitmap({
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
  const pageOrder = usePageOrderDisplay();
  const pageColumnAlignment = getPdfPageColumnAlignment({
    columnWidth: documentColumnWidth,
    pageWidth: outerWidth,
  });
  const retainAnnotationAppearances =
    shouldRender && hasBaseCanvasRendered && isPageNearViewport;

  const {
    annotations: pdfAnnotations,
    annotationAppearances,
    unsupportedAppearanceIds,
    selectedAnnotationId: selectedPdfAnnotationId,
    selectedAnnotationIds: selectedPdfAnnotationIds,
    setAnnotations: setPdfAnnotations,
    setSelectedAnnotationIds: setSelectedPdfAnnotationIds,
    loadAnnotationAppearances: loadPdfAnnotationAppearances,
  } = usePdfImportedAnnotations({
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
    devicePixelRatio: windowDpr,
    settledRasterDpr,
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

  const isCopy = copyOf !== undefined;
  const handlePageRenderSuccess = useCallback(() => {
    setHasBaseCanvasRendered(true);
    if (!isCopy) onPageRenderSuccess?.(pageIndex);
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
    isCopy,
    onPageRenderSuccess,
    pageIndex,
    pageKey,
    safeRasterScale,
  ]);

  // A turned page keeps its own box (and so its pins and marks) and is drawn
  // turned inside a frame that takes the turned size in the page column.
  const viewRotation = pageViewRotation(pageOrder, pageKey);
  const quarterTurn = viewRotation === 90 || viewRotation === 270;
  const frameWidth = quarterTurn ? outerHeight : outerWidth;
  const frameHeight = quarterTurn ? outerWidth : outerHeight;
  const layoutStyle = {
    // Moved pages share one centred column, so they need no offset.
    transform: pageOrder.positions ? undefined : pageColumnAlignment.transform,
    ...pageOrderStyle(pageOrder, pageKey),
    transformOrigin: "top left",
  };

  return (
    <div
      data-page-frame={pageKey}
      style={
        viewRotation
          ? {
              position: "relative",
              flexShrink: 0,
              width: frameWidth,
              height: frameHeight,
              ...layoutStyle,
            }
          : { display: "contents" }
      }
    >
    <div
      ref={pageShellRef}
      id={isCopy ? undefined : `pdf-page-${pageIndex}`}
      data-page-index={isCopy ? undefined : pageIndex}
      data-copy-of={copyOf}
      data-user-scale={roundMetric(userScale)}
      data-base-scale={roundMetric(baseScale)}
      data-settled-raster-scale={roundMetric(settledRasterScale)}
      data-page-key={pageKey}
      data-page-rotation={pageRotation}
      data-view-rotation={viewRotation || undefined}
      // Paper size in PDF points (1/72 in) as displayed; measurements read it
      // so scales like 1/4" = 1' work at any zoom and on any screen.
      data-page-width-pt={originalSize?.width}
      data-page-height-pt={originalSize?.height}
      data-pdf-asset-id={assetId}
      data-pdf-page-inline-offset={pageOrder.positions ? 0 : pageColumnAlignment.inlineOffset}
      className="relative bg-white shadow-lg"
      style={{
        width: outerWidth,
        height: outerHeight,
        position: viewRotation ? "absolute" : "relative",
        // The raster stays at the paper size. Selected PDF grabbers may cross its edge.
        overflow: ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY && pdfAnnotations.some(
          ({ id }) => id === selectedPdfAnnotationId || selectedPdfAnnotationIds.has(id),
        ) ? "visible" : "hidden",
        ...(viewRotation
          ? {
              left: (frameWidth - outerWidth) / 2,
              top: (frameHeight - outerHeight) / 2,
              transform: `rotate(${viewRotation}deg)`,
              transformOrigin: "center",
            }
          : layoutStyle),
      }}
    >
      {pagePreview ? (
        <img
          data-pdf-page-preview
          src={pagePreview.src}
          alt=""
          aria-hidden
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full select-none"
        />
      ) : null}
      <div
        data-pdf-base-raster
        style={{
          width: renderWidth,
          height: renderHeight,
          position: "absolute",
          top: 0,
          left: 0,
          transform: `scale(${ratio})`,
          transformOrigin: "top left",
        }}
      >
        {shouldRender ? (
          <Page
            error={<PageUnavailable />}
            pageNumber={(copyOf ?? pageIndex) + 1}
            scale={cheapPageRasterScale * PDF_DPI_FACTOR}
            renderMode="none"
            renderTextLayer={false}
            // As in Survey, start native links and form controls alongside the first raster.
            renderAnnotationLayer
            renderForms
            filterAnnotations={nativePdfAnnotationsOnly}
            onRenderError={handlePageRenderError}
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
              registerTextPage(pageKey, p as unknown as Parameters<typeof registerTextPage>[1]);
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
              if (!isCopy) onPageLoadSuccess?.(pageIndex, nextNaturalSize);
            }}
          >
            {({ page }) => {
              const canvasPage =
                page as unknown as PdfAnnotationSuppressedCanvasPage;
              let canvasRasterScale = cheapPageRasterScale;
              if (!naturalSize && !layoutSize) {
                const unitViewport = canvasPage.getViewport({ scale: 1 });
                if (unitViewport.width > 0 && unitViewport.height > 0) {
                  const pageOriginalSize = {
                    width: unitViewport.width,
                    height: unitViewport.height,
                  };
                  canvasRasterScale = getPdfBaseScaleMetrics({
                    baseScale,
                    devicePixelRatio: dpr,
                    originalSize: pageOriginalSize,
                    naturalSize: getPdfCssSizeFromOriginalSize({
                      originalWidth: unitViewport.width,
                      originalHeight: unitViewport.height,
                    }),
                    layoutSize: null,
                    initialBaseScale: INITIAL_BASE_SCALE,
                    budgetDevicePixelRatio: pdfDevicePixelRatioForBaseScale(
                      0,
                      windowDpr,
                    ),
                  }).cheapPageRasterScale;
                }
              }
              return (
                <>
                  <PdfAnnotationSuppressedCanvas
                    page={canvasPage}
                    scale={canvasRasterScale * PDF_DPI_FACTOR}
                    devicePixelRatio={dpr}
                    onRenderSuccess={handlePageRenderSuccess}
                    onRenderError={handlePageRenderError}
                  />
                  {textSelect && textHost ? createPortal(
                    <SelectablePdfText scale={canvasRasterScale * PDF_DPI_FACTOR}
                      ratio={ratio} width={renderWidth} height={renderHeight} />,
                    textHost,
                  ) : null}
                </>
              );
            }}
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
      {textSelect && shouldRender ? (
        <div ref={setTextHost} data-pdf-text-selection-layer={owner ?? ""} data-selectable=""
          className="pointer-events-none absolute inset-0 z-[65] overflow-hidden" />
      ) : null}
      <PdfBaseScaleOverlays
        sourcePageIndex={copyOf ?? pageIndex}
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
      {originalSize && originalSize.width > 0 ? (
        // Paper (Nightly suite-match): hidden unless <html data-paper-overlay>
        // (paper-overlays.ts, paper-overlays.css). Above the page picture,
        // under the grid that follows and every mark.
        <div
          data-pdf-page-paper
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={
            {
              zIndex: 4,
              "--page-paper-px-per-pt": outerWidth / originalSize.width,
            } as CSSProperties
          }
        />
      ) : null}
      {originalSize && originalSize.width > 0 ? (
        // Page grid (Nightly): hidden unless <html data-page-grid="on">
        // (page-grid.ts, globals.css). Above the page picture, below the
        // imported PDF annotations, nodes and Walkthru annotations.
        <div
          data-pdf-page-grid
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={
            {
              zIndex: 4,
              "--page-grid-px-per-pt": outerWidth / originalSize.width,
            } as CSSProperties
          }
        />
      ) : null}
    </div>
    </div>
  );
}

export const MemoBaseScalePage = memo(BaseScalePage);

function SelectablePdfText({ scale, ratio, width, height }: {
  scale: number; ratio: number; width: number; height: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useTextDragRepair(ref);
  return (
    <div ref={ref} className="pdfjsTextLayer is-interactive pointer-events-auto absolute left-0 top-0 origin-top-left cursor-text"
      style={{
        width, height, transform: `scale(${ratio})`,
        "--scale-round-x": "1px", "--scale-round-y": "1px", "--scale-factor": 1,
        "--user-unit": scale, "--total-scale-factor": "calc(var(--scale-factor) * var(--user-unit))",
      } as CSSProperties}>
      <TextLayer />
    </div>
  );
}
