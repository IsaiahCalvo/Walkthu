"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughSignalListener,
} from "@/lib/walkthrough-events";
import { Document, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import {
  INITIAL_BASE_SCALE,
  HIGH_FIDELITY_INTERACTION_IDLE_MS,
  PageShimmer,
  PRELOAD_ROOT_MARGIN_PX,
  SHIMMER_HEIGHT_PX,
  SHIMMER_WIDTH_PX,
} from "./pdf-base-scale-page";
import {
  boundedPageIndices,
  preloadIndicesForPage,
  PRELOAD_PAGE_RADIUS,
} from "./pdf-page-window";
import { createPdfPageVisibilityRegistry } from "./pdf-page-visibility-registry";
import {
  addRenderedPageIndices,
  bumpPageBaseScales,
  initialPageLoadIndices,
  initialRenderedPageIndices,
} from "./pdf-renderer-model";
import { PdfRendererPages } from "./pdf-renderer-pages";
import {
  usePdfPageGeometry,
  type PdfPageGeometryPreparationResult,
} from "./use-pdf-page-geometry";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

export type PdfRendererHandle = {
  /** Re-rasterizes only the visible page window after zoom settles. */
  commitSettle: (targetScale: number) => void;
  /** Hydrates every page box without scheduling offscreen raster work. */
  prepareDocumentGeometry: () => Promise<PdfPageGeometryPreparationResult>;
  preparePage: (
    pageIndex: number,
    targetScale: number,
  ) => Promise<PdfPageGeometryPreparationResult>;
};

export type PdfRendererDocumentIdentity = {
  assetId: string;
  documentKey: string;
};

export type PdfRendererRegistrationEvent = {
  status: "ready" | "removed";
  identity: PdfRendererDocumentIdentity;
  handle: PdfRendererHandle;
};

type Props = {
  signedUrl: string;
  isActive?: boolean;
  activeTool: ToolId;
  /** CSS layout scale before the outer viewer transform. */
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Page wrappers use floorId in data-page-key for rail navigation.
  floorId: string;
  assetId?: string;
  /** Observer root; defaults to the browser viewport. */
  viewportRef?: RefObject<HTMLElement | null>;
  /** Registers the renderer handle by floor; callbacks survive next/dynamic. */
  onReady?: (floorId: string, event: PdfRendererRegistrationEvent) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

const ENABLE_PDF_DEBUG_LOGS = false;

type PdfRendererSessionProps = Omit<Props, "signedUrl"> & { file: string };

export function PdfRenderer(props: Props) {
  const { signedUrl, ...sessionProps } = props;
  return (
    <PdfRendererSession
      key={signedUrl}
      {...sessionProps}
      file={signedUrl}
    />
  );
}

function PdfRendererSession({
  file,
  isActive = true,
  activeTool,
  scale,
  onPagesLoaded,
  floorId,
  assetId = floorId,
  viewportRef,
  onReady,
  searchResultsByPage,
  activeSearchResultId,
}: PdfRendererSessionProps) {
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [firstPageReadyFor, setFirstPageReadyFor] = useState<string | null>(null);
  const firstPageReadyForRef = useRef<string | null>(null);
  const onPagesLoadedRef = useRef(onPagesLoaded);
  useEffect(() => {
    onPagesLoadedRef.current = onPagesLoaded;
  }, [onPagesLoaded]);

  // Fidelity is page-scoped so zoom settling never re-renders the whole PDF.
  const [pageBaseScales, setPageBaseScales] = useState<Record<number, number>>({});
  const [renderedPageIndices, setRenderedPageIndices] = useState<Set<number>>(
    initialRenderedPageIndices,
  );

  const pageVisibilityRegistryRef = useRef(createPdfPageVisibilityRegistry());

  // The imperative settle handle reads current page count through this ref.
  const pagesRef = useRef<number | null>(null);
  const latestTargetRasterScaleRef = useRef(INITIAL_BASE_SCALE);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    if (!isActive) return;
    if (pages !== null) onPagesLoadedRef.current(pages);
  }, [isActive, pages]);

  const firstPageReady = firstPageReadyFor === file;
  const {
    defaultPageSize,
    pageSizes,
    handleDocumentLoad,
    handlePageLoadSuccess,
    preparePageGeometry,
  } = usePdfPageGeometry({ file, firstPageReady, isActive });
  const documentColumnWidth =
    (pageSizes[0]?.width ?? defaultPageSize?.width ?? SHIMMER_WIDTH_PX) * scale;

  const ensurePagesReady = useCallback((indices: number[], targetScale: number) => {
    const totalPages = pagesRef.current;
    if (!totalPages) return;
    const inRange = boundedPageIndices(indices, totalPages);
    if (inRange.length === 0) return;

    const nextTarget = Math.max(INITIAL_BASE_SCALE, targetScale);
    latestTargetRasterScaleRef.current = Math.max(
      latestTargetRasterScaleRef.current,
      nextTarget,
    );

    setRenderedPageIndices((prev) => addRenderedPageIndices(prev, inRange));

    setPageBaseScales((prev) => {
      return bumpPageBaseScales(prev, inRange, nextTarget, INITIAL_BASE_SCALE);
    });
  }, []);

  const refreshVisiblePages = useCallback(() => {
    const totalPages = pagesRef.current;
    if (!isActive || !totalPages) return;
    const root = viewportRef?.current ?? null;
    const viewportRect = root?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };

    const { preloadIndices } = pageVisibilityRegistryRef.current.refreshVisiblePages({
      viewportRect,
      totalPages,
    });
    if (preloadIndices.length > 0) {
      ensurePagesReady(
        preloadIndices,
        latestTargetRasterScaleRef.current,
      );
    }
  }, [ensurePagesReady, isActive, viewportRef]);

  const handlePageRenderSuccess = useCallback((pageIndex: number) => {
    if (pageIndex !== 0 || firstPageReadyForRef.current === file) return;
    firstPageReadyForRef.current = file;
    setFirstPageReadyFor(file);
  }, [file]);

  // Do not schedule neighboring pages until page one has painted. Afterwards,
  // the viewport observer and spacer estimate keep only the nearby window hot.
  useEffect(() => {
    if (!isActive) return;
    if (!firstPageReady) return;
    if (pages === null || pages === 0) return;
    const root = viewportRef?.current ?? null;
    const pageRegistry = pageVisibilityRegistryRef.current;
    pageRegistry.clear();
    let refreshRafId: number | null = null;
    let interactionRefreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshRafId !== null) return;
      refreshRafId = window.requestAnimationFrame(() => {
        refreshRafId = null;
        refreshVisiblePages();
      });
    };
    const scheduleInteractionRefresh = () => {
      if (interactionRefreshTimer !== null) {
        window.clearTimeout(interactionRefreshTimer);
      }
      interactionRefreshTimer = window.setTimeout(() => {
        interactionRefreshTimer = null;
        scheduleRefresh();
      }, HIGH_FIDELITY_INTERACTION_IDLE_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const pagesToPreload = new Set<number>();
        for (const entry of entries) {
          const idx = pageRegistry.register(entry.target as HTMLElement);
          if (idx === null) continue;
          if (entry.isIntersecting) {
            pageRegistry.setPageVisible(idx, true);
            const totalPages = pagesRef.current;
            if (totalPages !== null) {
              for (const target of preloadIndicesForPage({
                pageIndex: idx,
                totalPages,
              })) {
                pagesToPreload.add(target);
              }
            }
          } else {
            pageRegistry.setPageVisible(idx, false);
          }
        }
        if (pagesToPreload.size > 0) {
          ensurePagesReady(
            [...pagesToPreload],
            latestTargetRasterScaleRef.current,
          );
        }
        scheduleRefresh();
      },
      { root, rootMargin: `${PRELOAD_ROOT_MARGIN_PX}px 0px`, threshold: 0 },
    );

    // Scope discovery by floor because multiple renderers can stay mounted.
    const wrappers = pageRegistry.discover({ floorId });
    for (const node of wrappers) {
      observer.observe(node);
    }

    scheduleRefresh();
    root?.addEventListener("scroll", scheduleRefresh, { passive: true });
    const removeViewerInteraction = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      scheduleInteractionRefresh,
    );

    return () => {
      observer.disconnect();
      root?.removeEventListener("scroll", scheduleRefresh);
      removeViewerInteraction();
      pageRegistry.clear();
      if (refreshRafId !== null) window.cancelAnimationFrame(refreshRafId);
      if (interactionRefreshTimer !== null) {
        window.clearTimeout(interactionRefreshTimer);
      }
    };
  }, [
    ensurePagesReady,
    floorId,
    firstPageReady,
    isActive,
    pages,
    refreshVisiblePages,
    viewportRef,
  ]);

  // Register once; state refs keep the imperative handle current.
  useEffect(() => {
    if (!onReady) return;
    const handle: PdfRendererHandle = {
      prepareDocumentGeometry() {
        const totalPages = pagesRef.current;
        return preparePageGeometry(totalPages ? totalPages - 1 : 0);
      },
      async preparePage(pageIndex: number, targetScale: number) {
        const totalPages = pagesRef.current;
        ensurePagesReady(
          totalPages
            ? preloadIndicesForPage({
                pageIndex,
                totalPages,
                radius: PRELOAD_PAGE_RADIUS,
              })
            : [
                pageIndex - 2,
                pageIndex - 1,
                pageIndex,
                pageIndex + 1,
                pageIndex + 2,
              ],
          targetScale,
        );
        return preparePageGeometry(pageIndex);
      },
      commitSettle(targetScale: number) {
        const totalPages = pagesRef.current;
        if (!totalPages) return;
        latestTargetRasterScaleRef.current = Math.max(
          latestTargetRasterScaleRef.current,
          Math.max(INITIAL_BASE_SCALE, targetScale),
        );
        const viewport = viewportRef?.current ?? null;
        const viewportRect = viewport?.getBoundingClientRect() ?? null;
        const pageWindow = pageVisibilityRegistryRef.current.settlePageWindow({
          totalPages,
          targetScale,
          viewportRect,
        });
        if (pageWindow.targetIndices.length === 0) return;

        ensurePagesReady(pageWindow.targetIndices, targetScale);
        if (ENABLE_PDF_DEBUG_LOGS) {
          console.log("[zoom:rasterize]", {
            floorId,
            targetIndices: pageWindow.targetIndices,
            targetScale,
            includeNeighbours: pageWindow.includeNeighbours,
            highFidelityVisibleOnly: pageWindow.highFidelityVisibleOnly,
            ts: Date.now(),
          });
        }
      },
    };
    const identity = { assetId, documentKey: file };
    onReady(floorId, { status: "ready", identity, handle });
    return () => {
      onReady(floorId, { status: "removed", identity, handle });
    };
  }, [assetId, ensurePagesReady, file, floorId, onReady, preparePageGeometry, viewportRef]);

  if (error) {
    return (
      <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        Couldn&rsquo;t load PDF{" · "}
        {error.message}
      </div>
    );
  }

  return (
    <div
      data-testid="pdf-renderer"
      data-state={isActive ? "active" : "inactive"}
      data-floor-id={floorId}
      data-pdf-asset-id={assetId}
      style={{ width: documentColumnWidth }}
    >
      <Document
        file={file}
        onLoadSuccess={(pdf) => {
          pagesRef.current = pdf.numPages;
          handleDocumentLoad(pdf);
          setPages(pdf.numPages);
          setRenderedPageIndices((prev) =>
            addRenderedPageIndices(prev, initialPageLoadIndices(pdf.numPages)),
          );
        }}
        onLoadError={(e) =>
          setError(e instanceof Error ? e : new Error(String(e)))
        }
        loading={
          <PageShimmer
            width={SHIMMER_WIDTH_PX * scale}
            height={SHIMMER_HEIGHT_PX * scale}
          />
        }
        className="flex w-full flex-col gap-6"
      >
        <PdfRendererPages
          pages={pages}
          scale={scale}
          pageBaseScales={pageBaseScales}
          renderedPageIndices={renderedPageIndices}
          floorId={floorId}
          assetId={assetId}
          activeTool={activeTool}
          searchResultsByPage={searchResultsByPage}
          activeSearchResultId={activeSearchResultId}
          documentKey={file}
          documentColumnWidth={documentColumnWidth}
          defaultPageSize={defaultPageSize}
          pageSizes={pageSizes}
          onPageLoadSuccess={handlePageLoadSuccess}
          onPageRenderSuccess={handlePageRenderSuccess}
        />
      </Document>
    </div>
  );
}
