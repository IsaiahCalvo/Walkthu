"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughSignalListener,
} from "@/lib/walkthrough-events";
import {
  markBrowserMetricStart,
  recordBrowserMetricEnd,
} from "@/lib/performance/browser-metrics";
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

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

export type PdfRendererHandle = {
  /**
   * Plan 02-26 — fired by walkthrough-viewer.tsx after the user stops
   * zooming for `RASTERIZE_SETTLE_MS` and the live display scale
   * exceeds the renderer's current bitmap fidelity. Updates ONLY the
   * pages that are currently visible in the viewport ± 1 neighbour on
   * each side. Other pages keep their existing base scale (CSS-
   * downscale of the prior bitmap is sharp until the user scrolls to
   * them, at which point the next settle bumps them). Halves or
   * quarters perceived settle time on multi-page PDFs.
   */
  commitSettle: (targetScale: number) => void;
  preparePage: (pageIndex: number, targetScale: number) => void;
};

type Props = {
  signedUrl: string;
  isActive?: boolean;
  activeTool: ToolId;
  /**
   * Plan 02-23 — the layout scale. Post Plan 02-23 the OUTER zoom layer
   * transform in walkthrough-viewer.tsx owns all user-visible scale, so
   * AssetCanvas passes `PAGE_LAYOUT_SCALE = 1` here. This is the size of
   * each page's CSS box BEFORE the outer transform applies.
   */
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Plan 02-16 FIX 2 — threaded down so each pageWrapper carries
  // `data-page-key="${floorId}:${pageIndex}"` matching the FloorRail key
  // shape (floor-rail.tsx:45). Plan 02-19 keeps the marker because future
  // page-aware features (active-page indicator, jump-to-page) still query it.
  floorId: string;
  /**
   * Plan 02-26 — viewer viewport ref forwarded down. Used as the
   * IntersectionObserver `root` so "visible" means "intersects the
   * viewer's viewport" rather than "intersects the browser viewport".
   * Optional because the renderer can default to `null` (browser
   * viewport) which is a sensible fallback if the consumer doesn't
   * forward a ref.
   */
  viewportRef?: RefObject<HTMLElement | null>;
  /**
   * Plan 02-26 — registration callback fired on mount with the
   * renderer's imperative handle, and on unmount with `null`. The
   * viewer (via AssetCanvas) records the handle keyed by floorId so
   * its zoom-settle effect can call `commitSettle(targetScale)` on the
   * right renderer(s). Callback-based instead of forwardRef because
   * `next/dynamic` does not forward refs cleanly through its dynamic
   * loader wrapper.
   */
  onReady?: (floorId: string, handle: PdfRendererHandle | null) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

const ENABLE_PDF_DEBUG_LOGS = false;

export function PdfRenderer({
  signedUrl,
  isActive = true,
  activeTool,
  scale,
  onPagesLoaded,
  floorId,
  viewportRef,
  onReady,
  searchResultsByPage,
  activeSearchResultId,
}: Props) {
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const rendererRef = useRef<HTMLDivElement | null>(null);
  const onPagesLoadedRef = useRef(onPagesLoaded);
  useEffect(() => {
    onPagesLoadedRef.current = onPagesLoaded;
  }, [onPagesLoaded]);

  // Plan 02-26 — per-page rasterization fidelity. Was a single
  // `committedBaseScale` lifted to walkthrough-viewer.tsx in Plan 02-24;
  // now lives entirely inside this renderer so the settle hook can
  // update only the visible-window indices instead of every page.
  const [pageBaseScales, setPageBaseScales] = useState<Record<number, number>>({});
  const [renderedPageIndices, setRenderedPageIndices] = useState<Set<number>>(
    initialRenderedPageIndices,
  );

  const pageVisibilityRegistryRef = useRef(createPdfPageVisibilityRegistry());
  const pdfMetricKey = useMemo(
    () => `${floorId}:${signedUrl}`,
    [floorId, signedUrl],
  );

  // Plan 02-26 — pages count mirrored into a ref so commitSettle reads
  // a fresh value without depending on React state closure timing.
  const pagesRef = useRef<number | null>(null);
  const latestTargetRasterScaleRef = useRef(INITIAL_BASE_SCALE);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    if (!isActive) return;
    if (pages !== null) onPagesLoadedRef.current(pages);
  }, [isActive, pages]);

  // Plan 02-14 — react-pdf FAQ: pass a memoized object to <Document file>
  // (or a stable string). A new object literal on each render triggers a
  // re-fetch of the PDF. We pass a string so this is already stable, but
  // memoizing future-proofs against accidental literal regressions and
  // keeps a single source of truth at the top of the component.
  // Source: node_modules/react-pdf/wiki/Frequently-Asked-Questions
  // ("React-PDF reloads itself with every render or fetches a file twice").
  const file = useMemo(() => signedUrl, [signedUrl]);

  useEffect(() => {
    markBrowserMetricStart("pdf.open", pdfMetricKey);
  }, [pdfMetricKey]);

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

  const ensureEstimatedViewportPagesReady = useCallback(() => {
    const totalPages = pagesRef.current;
    if (!isActive || !totalPages) return;
    const root = viewportRef?.current ?? null;
    const rendererNode = rendererRef.current;
    if (!rendererNode) return;

    const viewportRect = root?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
    const rendererRect = rendererNode.getBoundingClientRect();
    const viewportCenterY = (viewportRect.top + viewportRect.bottom) / 2;
    const offsetY = Math.max(0, viewportCenterY - rendererRect.top);
    const pageStride = SHIMMER_HEIGHT_PX * scale + 24;
    const estimatedPageIndex = Math.min(
      totalPages - 1,
      Math.max(0, Math.floor(offsetY / pageStride)),
    );

    ensurePagesReady(
      preloadIndicesForPage({
        pageIndex: estimatedPageIndex,
        totalPages,
        radius: PRELOAD_PAGE_RADIUS + 1,
      }),
      latestTargetRasterScaleRef.current,
    );
  }, [ensurePagesReady, isActive, scale, viewportRef]);

  // Plan 02-26 — IntersectionObserver wired to the viewer viewport. Each
  // BaseScalePage outer wrapper carries `data-page-index={i}`. We query
  // those nodes after pages are known, observe each one, and toggle the
  // index in `visibleIndicesRef` on entry/exit. `threshold: 0` →
  // "intersecting" means any pixel of the page wrapper is inside the
  // viewport; combined with ± 1 neighbour expansion in commitSettle this
  // gives a generous "near-visible" window without burning rasterize on
  // truly off-screen pages.
  useEffect(() => {
    if (!isActive) return;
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
        ensureEstimatedViewportPagesReady();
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

    // Observe all pageWrappers belonging to THIS floor. Multi-floor
    // setups have multiple PdfRenderer instances; query within this
    // floor's data-page-key prefix to avoid cross-floor observation.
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
    ensureEstimatedViewportPagesReady,
    ensurePagesReady,
    floorId,
    isActive,
    pages,
    refreshVisiblePages,
    renderedPageIndices,
    viewportRef,
  ]);

  // Plan 02-26 — register/unregister the renderer's imperative handle
  // with the parent. Effect runs once on mount and once on unmount; the
  // handle's closure captures the per-page state setter and the page visibility
  // registry, so every call sees fresh values without re-registering on each
  // render.
  useEffect(() => {
    if (!onReady) return;
    const handle: PdfRendererHandle = {
      preparePage(pageIndex: number, targetScale: number) {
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
    onReady(floorId, handle);
    return () => {
      onReady(floorId, null);
    };
  }, [ensurePagesReady, floorId, onReady, viewportRef]);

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
      ref={rendererRef}
      data-testid="pdf-renderer"
      data-state={isActive ? "active" : "inactive"}
    >
      <Document
        file={file}
        onLoadSuccess={(pdf) => {
          setPages(pdf.numPages);
          recordBrowserMetricEnd("pdf.open", pdfMetricKey, {
            floorId,
            pages: pdf.numPages,
          });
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
        className="flex flex-col items-center gap-6"
      >
        <PdfRendererPages
          pages={pages}
          isActive={isActive}
          scale={scale}
          pageBaseScales={pageBaseScales}
          renderedPageIndices={renderedPageIndices}
          floorId={floorId}
          activeTool={activeTool}
          searchResultsByPage={searchResultsByPage}
          activeSearchResultId={activeSearchResultId}
        />
      </Document>
    </div>
  );
}
