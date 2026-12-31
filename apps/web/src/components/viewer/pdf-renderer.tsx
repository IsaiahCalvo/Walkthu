"use client";

import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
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
  OpeningPlaceholder,
  PRELOAD_ROOT_MARGIN_PX,
  SHIMMER_HEIGHT_PX,
  SHIMMER_WIDTH_PX,
} from "./pdf-base-scale-page";
import {
  boundedPageIndices,
  preloadIndicesForPage,
  PRELOAD_PAGE_RADIUS,
} from "./pdf-page-window";
import { MAX_FULL_PAGE_SHARP_RASTER_SCALE } from "./pdf-render-math";
import { MIN_RASTER_TARGET } from "./viewer-transform";
import { createPdfPageVisibilityRegistry } from "./pdf-page-visibility-registry";
import { fillPagePreviews, previewFillOrder } from "./use-pdf-page-preview";
import {
  bumpPageBaseScales,
  initialPageLoadIndices,
  initialRenderedPageIndices,
  replaceRenderedPageIndices,
} from "./pdf-renderer-model";
import { usePageOrderDisplay } from "./page-order-display";
import { PdfRendererPages } from "./pdf-renderer-pages";
import { usePdfDeviceSource } from "./use-pdf-device-source";
import { pdfFallbackFileUrl, reportMissingR2Copy } from "./pdf-r2-fallback";
import {
  usePdfPageGeometry,
  type PdfPageGeometryPreparationResult,
} from "./use-pdf-page-geometry";
import { publishRailPageShapes } from "./rail-page-shapes";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import { useTryAgainWhenBack } from "@/components/try-again-button";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
askAgainForPdfReader(pdfjs);

/** Pages each side of the screen that get a preview made in idle time. */
const PREVIEW_FILL_RADIUS = 12;
/** Preview making waits this long after the view last moved. */
const PREVIEW_FILL_QUIET_MS = 500;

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
  preview?: {
    url: string;
    width: number;
    height: number;
  } | null;
  isActive?: boolean;
  activeTool: ToolId;
  /** CSS layout scale before the outer viewer transform. */
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Page wrappers use floorId in data-page-key for rail navigation.
  floorId: string;
  assetId?: string;
  /**
   * Write-once storage path of the asset. With `assetId` it keys the copy of
   * the PDF kept on this device; without it nothing is cached.
   */
  storagePath?: string | null;
  /** Observer root; defaults to the browser viewport. */
  viewportRef?: RefObject<HTMLElement | null>;
  /** Registers the renderer handle by floor; callbacks survive next/dynamic. */
  onReady?: (floorId: string, event: PdfRendererRegistrationEvent) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

const ENABLE_PDF_DEBUG_LOGS = false;
const PREPARED_PAGE_WINDOW_RELEASE_MS = 1_500;
// Keep the initial response streaming while PDF.js retains same-origin range
// support. Range-only loading serializes several prerequisite chunks for common
// non-linearized floor plans, making every network round trip block first paint.
// A 512 KiB chunk still bounds any supplemental range requests.
const PDF_DOCUMENT_RANGE_OPTIONS = {
  ...pdfjsFontOptions,
  disableStream: false,
  disableAutoFetch: false,
  rangeChunkSize: 512 * 1024,
} as const;

type PdfRendererSessionProps = Omit<Props, "signedUrl"> & { file: string };

export function PdfRenderer(props: Props) {
  const { signedUrl, ...sessionProps } = props;
  // Write-once storagePath uniquely identifies the underlying PDF file.
  // Keeping the session mounted across signed URL refreshes (and preview URL
  // changes) avoids tearing down pdf.js and re-allocating page canvases while
  // the same sheet is already loaded in memory.
  const sessionKey = sessionProps.storagePath
    ? `${sessionProps.assetId ?? sessionProps.floorId}\u0000${sessionProps.storagePath}`
    : signedUrl;
  return (
    <PdfRendererSession
      key={sessionKey}
      {...sessionProps}
      file={signedUrl}
    />
  );
}

function PdfRendererSession({
  file,
  preview,
  isActive = true,
  activeTool,
  scale,
  onPagesLoaded,
  floorId,
  assetId = floorId,
  storagePath = null,
  viewportRef,
  onReady,
  searchResultsByPage,
  activeSearchResultId,
}: PdfRendererSessionProps) {
  const pageOrder = usePageOrderDisplay();
  const [sessionFile, setSessionFile] = useState(file);
  const [pages, setPages] = useState<number | null>(null);
  const deviceCacheKey = useMemo(
    () => (storagePath ? { assetId, storagePath } : null),
    [assetId, storagePath],
  );
  // Set once when the R2 link failed; the session keeps `sessionFile` as its identity.
  const [fallbackFile, setFallbackFile] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useTryAgainWhenBack(Boolean(error), () => setError(null));
  const [skipDeviceCopy, setSkipDeviceCopy] = useState(false);
  // If the prior signed URL failed to load (e.g. expired before first fetch),
  // adopt a refreshed URL for the same asset so the session can recover.
  if (error && file !== sessionFile) {
    setError(null);
    setFallbackFile(null);
    setSessionFile(file);
  }
  const {
    documentFile,
    source: documentSource,
    rememberDocument,
  } = usePdfDeviceSource(fallbackFile ?? sessionFile, deviceCacheKey, skipDeviceCopy);
  const [firstPageReadyFor, setFirstPageReadyFor] = useState<string | null>(
    null,
  );
  const [previewDismissedFor, setPreviewDismissedFor] = useState<string | null>(
    null,
  );
  const [previewFailedForUrl, setPreviewFailedForUrl] = useState<string | null>(
    null,
  );
  const previewFailed = Boolean(
    preview?.url && previewFailedForUrl === preview.url,
  );
  const firstPageReadyForRef = useRef<string | null>(null);
  const previewDismissalFrameRef = useRef<number | null>(null);
  const onPagesLoadedRef = useRef(onPagesLoaded);
  useEffect(() => {
    onPagesLoadedRef.current = onPagesLoaded;
  }, [onPagesLoaded]);

  // Fidelity is page-scoped so zoom settling never re-renders the whole PDF.
  const [pageBaseScales, setPageBaseScales] = useState<Record<number, number>>(
    {},
  );
  const [renderedPageIndices, setRenderedPageIndices] = useState<Set<number>>(
    initialRenderedPageIndices,
  );
  const activePageWindowRef = useRef(initialPageLoadIndices(1));
  // Navigation preflights geometry before moving the layer. Retain the active
  // window plus only the latest destination until it is visible or abandoned.
  const preparedPageWindowRef = useRef<{
    requestId: number;
    targetPageIndex: number;
    indices: number[];
    releaseTimerId: number | null;
  } | null>(null);
  const nextPreparationRequestIdRef = useRef(1);
  const isActiveRef = useRef(isActive);
  const observerGenerationRef = useRef(0);

  const pageVisibilityRegistryRef = useRef(createPdfPageVisibilityRegistry());

  // The imperative settle handle reads current page count through this ref.
  const pagesRef = useRef<number | null>(null);
  const currentWindowScaleRef = useRef(INITIAL_BASE_SCALE);
  const latestTargetRasterScaleRef = useRef(INITIAL_BASE_SCALE);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  const clearPreparedPageWindow = useCallback((requestId?: number) => {
    const preparedWindow = preparedPageWindowRef.current;
    if (!preparedWindow) return false;
    if (requestId !== undefined && preparedWindow.requestId !== requestId) {
      return false;
    }
    if (preparedWindow.releaseTimerId !== null) {
      window.clearTimeout(preparedWindow.releaseTimerId);
    }
    preparedPageWindowRef.current = null;
    return true;
  }, []);

  useLayoutEffect(() => {
    isActiveRef.current = isActive;
    if (!isActive) {
      nextPreparationRequestIdRef.current += 1;
      clearPreparedPageWindow();
      setRenderedPageIndices((previous) =>
        replaceRenderedPageIndices(previous, activePageWindowRef.current),
      );
    }
    return () => {
      isActiveRef.current = false;
      nextPreparationRequestIdRef.current += 1;
      clearPreparedPageWindow();
    };
  }, [clearPreparedPageWindow, isActive]);

  useEffect(() => {
    if (!isActive) return;
    if (pages !== null) onPagesLoadedRef.current(pages);
  }, [isActive, pages]);

  const firstPageReady = firstPageReadyFor === sessionFile;
  const {
    defaultPageSize,
    pageSizes,
    handleDocumentLoad,
    handlePageLoadSuccess,
    preparePageGeometry,
  } = usePdfPageGeometry({ file: sessionFile, firstPageReady, isActive });
  useEffect(() => {
    publishRailPageShapes(floorId, defaultPageSize, pageSizes);
  }, [defaultPageSize, floorId, pageSizes]);
  const documentColumnWidth =
    (pageSizes[0]?.width ?? defaultPageSize?.width ?? SHIMMER_WIDTH_PX) * scale;

  const ensurePagesReady = useCallback(
    (indices: number[], targetScale: number) => {
      if (!isActiveRef.current) return;
      const totalPages = pagesRef.current;
      if (!totalPages) return;
      const inRange = boundedPageIndices(indices, totalPages);
      if (inRange.length === 0) return;
      activePageWindowRef.current = inRange;
      const mountedWindow = boundedPageIndices(
        [...inRange, ...(preparedPageWindowRef.current?.indices ?? [])],
        totalPages,
      );

      const nextTarget = Math.max(MIN_RASTER_TARGET, targetScale);

      setRenderedPageIndices((prev) =>
        replaceRenderedPageIndices(prev, mountedWindow),
      );

      setPageBaseScales((prev) => {
        return bumpPageBaseScales(
          prev,
          mountedWindow,
          nextTarget,
          MIN_RASTER_TARGET,
        );
      });
    },
    [],
  );

  const ensureVisiblePagesReady = useCallback(
    (windowScale: number, rasterScale: number) => {
      const totalPages = pagesRef.current;
      if (!isActiveRef.current || !totalPages) return null;
      const viewport = viewportRef?.current ?? null;
      const viewportRect = viewport?.getBoundingClientRect() ?? null;
      const pageWindow = pageVisibilityRegistryRef.current.settlePageWindow({
        totalPages,
        targetScale: windowScale,
        viewportRect,
      });
      const visibleIndices =
        pageVisibilityRegistryRef.current.getVisibleIndices();
      // IO refreshes and zoom settle must share one retention policy. Otherwise
      // they alternately mount radius-two and radius-one windows after each zoom.
      if (
        visibleIndices.size > 0 &&
        windowScale <= MAX_FULL_PAGE_SHARP_RASTER_SCALE
      ) {
        pageWindow.targetIndices = boundedPageIndices(
          [...visibleIndices].flatMap((pageIndex) =>
            preloadIndicesForPage({ pageIndex, totalPages }),
          ),
          totalPages,
        );
      }
      if (pageWindow.targetIndices.length === 0) return pageWindow;
      ensurePagesReady(pageWindow.targetIndices, rasterScale);
      return pageWindow;
    },
    [ensurePagesReady, viewportRef],
  );

  const releasePreparedWindowIfVisible = useCallback(
    (visibleIndices: Set<number>) => {
      const preparedWindow = preparedPageWindowRef.current;
      if (
        !preparedWindow ||
        !visibleIndices.has(preparedWindow.targetPageIndex)
      ) {
        return;
      }
      clearPreparedPageWindow(preparedWindow.requestId);
    },
    [clearPreparedPageWindow],
  );

  const pdfDocumentRef = useRef<Parameters<typeof fillPagePreviews>[0]["pdf"] | null>(null);
  const lastViewerInteractionRef = useRef(0);
  const previewFillTimerRef = useRef<number | null>(null);
  const previewFillSignalRef = useRef<{ canceled: boolean } | null>(null);
  const schedulePreviewFill = useCallback(
    (visibleIndices: Set<number>) => {
      const pdf = pdfDocumentRef.current;
      const totalPages = pagesRef.current;
      if (!pdf || !totalPages || visibleIndices.size === 0) return;
      const order = previewFillOrder(visibleIndices, totalPages, PREVIEW_FILL_RADIUS);
      if (previewFillTimerRef.current !== null) {
        window.clearTimeout(previewFillTimerRef.current);
      }
      if (previewFillSignalRef.current) previewFillSignalRef.current.canceled = true;
      const signal = { canceled: false };
      previewFillSignalRef.current = signal;
      previewFillTimerRef.current = window.setTimeout(() => {
        previewFillTimerRef.current = null;
        const isBusy = () =>
          performance.now() - lastViewerInteractionRef.current < PREVIEW_FILL_QUIET_MS;
        void fillPagePreviews({
          pdf,
          deviceKey: deviceCacheKey,
          fallbackKey: `${floorId}:${assetId}`,
          pageIndices: order,
          isBusy,
          signal,
        });
      }, PREVIEW_FILL_QUIET_MS);
    },
    [assetId, deviceCacheKey, floorId],
  );
  useEffect(() => {
    const removeListener = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      () => {
        lastViewerInteractionRef.current = performance.now();
      },
    );
    return () => {
      removeListener();
      pdfDocumentRef.current = null;
      if (previewFillTimerRef.current !== null) {
        window.clearTimeout(previewFillTimerRef.current);
      }
      if (previewFillSignalRef.current) previewFillSignalRef.current.canceled = true;
    };
  }, []);

  const refreshVisiblePages = useCallback(() => {
    const totalPages = pagesRef.current;
    if (!isActiveRef.current || !totalPages) return;
    const root = viewportRef?.current ?? null;
    const viewportRect = root?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
    const pageRegistry = pageVisibilityRegistryRef.current;
    if (pageRegistry.getPageElement(0) === null) {
      pageRegistry.discover({ floorId });
    }

    const { visibleIndices } = pageRegistry.refreshVisiblePages({
      viewportRect,
      totalPages,
    });
    releasePreparedWindowIfVisible(visibleIndices);
    if (visibleIndices.size > 0) {
      ensureVisiblePagesReady(
        currentWindowScaleRef.current,
        latestTargetRasterScaleRef.current,
      );
    }
    schedulePreviewFill(visibleIndices);
  }, [
    ensureVisiblePagesReady,
    floorId,
    releasePreparedWindowIfVisible,
    schedulePreviewFill,
    viewportRef,
  ]);

  const handlePageRenderSuccess = useCallback(
    (pageIndex: number) => {
      if (pageIndex !== 0 || firstPageReadyForRef.current === sessionFile) {
        return;
      }
      firstPageReadyForRef.current = sessionFile;
      setFirstPageReadyFor(sessionFile);
      previewDismissalFrameRef.current = window.requestAnimationFrame(() => {
        previewDismissalFrameRef.current = window.requestAnimationFrame(() => {
          previewDismissalFrameRef.current = null;
          setPreviewDismissedFor(sessionFile);
        });
      });
    },
    [sessionFile],
  );

  useEffect(
    () => () => {
      if (previewDismissalFrameRef.current !== null) {
        window.cancelAnimationFrame(previewDismissalFrameRef.current);
      }
    },
    [],
  );

  // Do not schedule neighboring pages until page one has painted. Afterwards,
  // the viewport observer and spacer estimate keep only the nearby window hot.
  useEffect(() => {
    if (!isActive) return;
    if (!firstPageReady) return;
    if (pages === null || pages === 0) return;
    const generation = observerGenerationRef.current + 1;
    observerGenerationRef.current = generation;
    let disposed = false;
    const isCurrentGeneration = () =>
      !disposed &&
      isActiveRef.current &&
      observerGenerationRef.current === generation;
    const root = viewportRef?.current ?? null;
    const pageRegistry = pageVisibilityRegistryRef.current;
    pageRegistry.clear();
    let refreshRafId: number | null = null;
    let interactionRefreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (!isCurrentGeneration()) return;
      if (refreshRafId !== null) return;
      refreshRafId = window.requestAnimationFrame(() => {
        refreshRafId = null;
        if (!isCurrentGeneration()) return;
        refreshVisiblePages();
      });
    };
    const scheduleInteractionRefresh = () => {
      if (!isCurrentGeneration()) return;
      if (interactionRefreshTimer !== null) {
        window.clearTimeout(interactionRefreshTimer);
      }
      interactionRefreshTimer = window.setTimeout(() => {
        interactionRefreshTimer = null;
        if (!isCurrentGeneration()) return;
        scheduleRefresh();
      }, HIGH_FIDELITY_INTERACTION_IDLE_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!isCurrentGeneration()) return;
        for (const entry of entries) {
          const idx = pageRegistry.register(entry.target as HTMLElement);
          if (idx === null) continue;
          if (entry.isIntersecting) {
            pageRegistry.setPageVisible(idx, true);
          } else {
            pageRegistry.setPageVisible(idx, false);
          }
        }
        let visibleIndices = pageRegistry.getVisibleIndices();
        const preparedTarget = preparedPageWindowRef.current?.targetPageIndex;
        if (
          preparedTarget !== undefined &&
          visibleIndices.has(preparedTarget)
        ) {
          const viewportRect = root?.getBoundingClientRect() ?? {
            left: 0,
            top: 0,
            right: window.innerWidth,
            bottom: window.innerHeight,
          };
          // This observer preloads 1600px beyond the viewport. Before treating
          // a prepared target as current, replace its expanded-margin positives
          // with synchronous, true viewport intersections. The prepared window
          // remains mounted separately until its target genuinely arrives.
          visibleIndices = pageRegistry.refreshVisiblePages({
            viewportRect,
            totalPages: pages,
          }).visibleIndices;
        }
        releasePreparedWindowIfVisible(visibleIndices);
        if (visibleIndices.size > 0) {
          ensureVisiblePagesReady(
            currentWindowScaleRef.current,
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
      disposed = true;
      if (observerGenerationRef.current === generation) {
        observerGenerationRef.current = generation + 1;
      }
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
    ensureVisiblePagesReady,
    floorId,
    firstPageReady,
    isActive,
    pages,
    refreshVisiblePages,
    releasePreparedWindowIfVisible,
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
        if (!isActiveRef.current) return preparePageGeometry(pageIndex);
        // A prior exact preparation may already have committed its transform,
        // while its observer/RAF refresh is still pending. Capture the actual
        // viewport before replacing that destination so it remains the active
        // raster during a slow superseding preflight.
        if (preparedPageWindowRef.current) refreshVisiblePages();
        currentWindowScaleRef.current = Math.max(
          INITIAL_BASE_SCALE,
          targetScale,
        );
        latestTargetRasterScaleRef.current = Math.max(
          MIN_RASTER_TARGET,
          targetScale,
        );
        const totalPages = pagesRef.current;
        const requestedWindow = totalPages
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
            ];
        const requestId = nextPreparationRequestIdRef.current;
        nextPreparationRequestIdRef.current += 1;
        clearPreparedPageWindow();
        preparedPageWindowRef.current = {
          requestId,
          targetPageIndex: pageIndex,
          indices: requestedWindow,
          releaseTimerId: null,
        };
        ensurePagesReady(activePageWindowRef.current, targetScale);
        let keepPreparedWindow = false;
        try {
          const result = await preparePageGeometry(pageIndex);
          keepPreparedWindow = Boolean(
            result.current && result.complete && result.exact,
          );
          const preparedWindow = preparedPageWindowRef.current;
          if (keepPreparedWindow && preparedWindow?.requestId === requestId) {
            preparedWindow.releaseTimerId = window.setTimeout(() => {
              if (!clearPreparedPageWindow(requestId)) return;
              ensurePagesReady(
                activePageWindowRef.current,
                latestTargetRasterScaleRef.current,
              );
            }, PREPARED_PAGE_WINDOW_RELEASE_MS);
          }
          return result;
        } finally {
          if (!keepPreparedWindow && clearPreparedPageWindow(requestId)) {
            ensurePagesReady(activePageWindowRef.current, targetScale);
          }
        }
      },
      commitSettle(targetScale: number) {
        if (!isActiveRef.current) return;
        currentWindowScaleRef.current = Math.max(
          INITIAL_BASE_SCALE,
          targetScale,
        );
        // Pages that join the window draw at the zoom they are seen at.
        latestTargetRasterScaleRef.current = Math.max(
          MIN_RASTER_TARGET,
          targetScale,
        );
        const pageWindow = ensureVisiblePagesReady(
          currentWindowScaleRef.current,
          latestTargetRasterScaleRef.current,
        );
        if (!pageWindow || pageWindow.targetIndices.length === 0) return;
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
  }, [
    assetId,
    clearPreparedPageWindow,
    ensurePagesReady,
    ensureVisiblePagesReady,
    file,
    floorId,
    onReady,
    preparePageGeometry,
    refreshVisiblePages,
  ]);

  if (error) {
    return (
      <div role="alert" className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        <div>
          {typeof navigator !== "undefined" && navigator.onLine === false
            ? "This PDF isn’t available offline. Reconnect and try again."
            : /^(InvalidPDF|FormatError)/.test(error.name)
              ? "Couldn’t load PDF. The file may be damaged."
              : unplannedFailureWords("Couldn’t load PDF", error)}
        </div>
        <button
          type="button"
          className="mt-2 min-h-10 rounded-md border border-current px-3 font-medium"
          onClick={() => setError(null)}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="pdf-renderer"
      data-state={isActive ? "active" : "inactive"}
      data-floor-id={floorId}
      data-pdf-asset-id={assetId}
      data-pdf-source={documentSource}
      className={pageOrder.positions ? "contents" : "relative"}
      style={pageOrder.positions ? undefined : { width: documentColumnWidth }}
    >
      {!pageOrder.positions && preview && previewDismissedFor !== sessionFile && !previewFailed ? (
        <div
          className="pointer-events-none absolute left-1/2 top-0 z-[1] -translate-x-1/2 overflow-hidden bg-white"
          style={{
            width: documentColumnWidth,
            height: documentColumnWidth * (preview.height / preview.width),
          }}
        >
          <img
            data-testid="pdf-first-page-preview"
            data-pdf-first-page-preview="true"
            src={preview.url}
            alt="PDF first page preview"
            decoding="async"
            fetchPriority="high"
            className="block h-full w-full object-contain"
            onError={() => setPreviewFailedForUrl(preview.url)}
          />
        </div>
      ) : null}
      {documentFile === null ? (
        <OpeningPlaceholder
          width={SHIMMER_WIDTH_PX * scale}
          height={SHIMMER_HEIGHT_PX * scale}
        />
      ) : (
        <Document
          file={documentFile}
          externalLinkTarget="_blank"
          options={PDF_DOCUMENT_RANGE_OPTIONS}
          onLoadSuccess={(pdf) => {
            rememberDocument(pdf);
            pdfDocumentRef.current = pdf;
            pagesRef.current = pdf.numPages;
            handleDocumentLoad(pdf);
            setPages(pdf.numPages);
            ensurePagesReady(
              initialPageLoadIndices(pdf.numPages),
              latestTargetRasterScaleRef.current,
            );
          }}
          onLoadError={(e) => {
            // A corrupt device copy is no evidence that the remote file is missing.
            if (documentSource === "device") {
              setSkipDeviceCopy(true);
              return;
            }
            const fallback = fallbackFile
              ? null
              : pdfFallbackFileUrl(sessionFile, assetId, storagePath);
            if (fallback) {
              if (navigator.onLine !== false) reportMissingR2Copy(assetId);
              setFallbackFile(fallback);
              return;
            }
            setError(e instanceof Error ? e : new Error(String(e)));
          }}
          loading={
            <OpeningPlaceholder
              width={SHIMMER_WIDTH_PX * scale}
              height={SHIMMER_HEIGHT_PX * scale}
            />
          }
          className={pageOrder.positions ? "contents" : "flex w-full flex-col gap-6"}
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
            documentKey={sessionFile}
            deviceCacheKey={deviceCacheKey}
            documentColumnWidth={documentColumnWidth}
            defaultPageSize={defaultPageSize}
            pageSizes={pageSizes}
            onPageLoadSuccess={handlePageLoadSuccess}
            onPageRenderSuccess={handlePageRenderSuccess}
          />
        </Document>
      )}
    </div>
  );
}
