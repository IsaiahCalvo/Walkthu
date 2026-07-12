import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughSignalListener,
} from "@/lib/walkthrough-events";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { PdfViewportWithRect } from "./pdf-imported-annotations";
import { enqueuePdfRender, type PdfRenderQueueTicket } from "./pdf-render-queue";
import {
  PDF_DPI_FACTOR,
  isPdfRenderCancellation,
  qualityLabel,
  roundMetric,
} from "./pdf-render-math";
import {
  HIGH_FIDELITY_TILE_OVERSAMPLE,
  planHighFidelityTiles,
} from "./pdf-high-fidelity-tiles";
import {
  canvasToPngBlob,
  clearPdfHighFidelityTileWork,
  createPdfHighFidelityTileScheduler,
  createPdfHighFidelityRenderRequest,
  createPdfHighFidelityTile,
  replacePdfHighFidelityTiles,
  revokePdfHighFidelityTileUrls,
  type PdfHighFidelityTile,
  type PdfHighFidelityTileUpdater,
  type PdfRenderTask,
} from "./pdf-high-fidelity-tiles-lifecycle";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";

export {
  replacePdfHighFidelityTiles,
  type PdfHighFidelityTile,
} from "./pdf-high-fidelity-tiles-lifecycle";
export {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT as VIEWER_INTERACTION_EVENT,
} from "@/lib/walkthrough-events";

export const HIGH_FIDELITY_INTERACTION_IDLE_MS = 250;

const HIGH_FIDELITY_TILE_DEBOUNCE_MS = 80;

export type PdfTileRenderablePage = {
  getViewport: (params: { scale: number }) => PdfViewportWithRect;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewportWithRect;
    transform?: number[];
  }) => PdfRenderTask;
};

type PdfPageSize = {
  width: number;
  height: number;
};

function logPdfRenderQueue(
  debugLogs: boolean,
  event: string,
  extra: Record<string, unknown> = {},
) {
  if (!debugLogs) return;
  console.log("[pdf:render-queue]", {
    event,
    ...extra,
  });
}

export function usePdfHighFidelityTiles<TPage extends PdfTileRenderablePage>({
  enabled = true,
  debugLogs = false,
  isActive = true,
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
}: {
  enabled?: boolean;
  debugLogs?: boolean;
  isActive?: boolean;
  shouldRender: boolean;
  originalSize: PdfPageSize | null;
  naturalSize: PdfPageSize | null;
  isPageNearViewport: boolean;
  floorId: string;
  pageIndex: number;
  pageKey: string;
  userScale: number;
  safeRasterScale: number;
  settledRasterScale: number;
  pageShellRef: RefObject<HTMLElement | null>;
  pdfPageRef: RefObject<TPage | null>;
}) {
  const [highFidelityTiles, setHighFidelityTiles] = useState<
    PdfHighFidelityTile[]
  >([]);
  const highFidelityTilesRef = useRef<PdfHighFidelityTile[]>([]);
  const tileRenderGenerationRef = useRef(0);

  const updateHighFidelityTiles = useCallback(
    (updater: PdfHighFidelityTileUpdater) => {
      setHighFidelityTiles((previousTiles) => {
        const nextTiles = replacePdfHighFidelityTiles({
          previousTiles,
          updater,
          revokeObjectUrl: URL.revokeObjectURL,
        });
        highFidelityTilesRef.current = nextTiles;
        return nextTiles;
      });
    },
    [],
  );

  useEffect(() => {
    return () => {
      tileRenderGenerationRef.current += 1;
      revokePdfHighFidelityTileUrls({
        tiles: highFidelityTilesRef.current,
        revokeObjectUrl: URL.revokeObjectURL,
      });
      highFidelityTilesRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (highFidelityTilesRef.current.length > 0) {
        queueMicrotask(() => updateHighFidelityTiles([]));
      }
      return;
    }
    // Hidden tabs cancel queued/current work but retain completed tile URLs so
    // returning to the PDF can paint immediately without rerasterizing.
    if (!isActive) return;
    if (!shouldRender || !originalSize || !naturalSize) {
      queueMicrotask(() => updateHighFidelityTiles([]));
      return;
    }
    if (!isPageNearViewport) {
      queueMicrotask(() => updateHighFidelityTiles([]));
      return;
    }

    const pageNaturalWidth = naturalSize.width;
    let disposed = false;
    const renderTasks = new Set<PdfRenderTask>();
    const queuedRenders = new Set<PdfRenderQueueTicket>();
    let lastTileKey = "";
    const generation = ++tileRenderGenerationRef.current;

    const scheduler = createPdfHighFidelityTileScheduler({
      interactionIdleMs: HIGH_FIDELITY_INTERACTION_IDLE_MS,
      now: () => performance.now(),
      render: () => {
        void renderVisibleTiles();
      },
      clearWork: (reason) => {
        if (queuedRenders.size > 0 || renderTasks.size > 0) {
          clearPdfHighFidelityTileWork({
            queuedRenders,
            renderTasks,
            reason,
          });
        }
      },
      setTimer: (callback, delayMs) => window.setTimeout(callback, delayMs),
      clearTimer: (timer) => window.clearTimeout(timer),
    });

    function onViewerInteraction() {
      lastTileKey = "";
      scheduler.handleViewerInteraction();
    }

    async function renderVisibleTiles() {
      const page = pdfPageRef.current;
      if (disposed) return;
      if (!page) {
        scheduler.schedule(100);
        return;
      }
      if (scheduler.scheduleUntilIdle()) return;
      const pageEl = pageShellRef.current;
      const viewportEl = pageEl?.closest(
        '[data-testid="viewer-viewport"]',
      ) as HTMLElement | null;
      if (!pageEl || !viewportEl) {
        scheduler.schedule(100);
        return;
      }

      const pageRect = pageEl.getBoundingClientRect();
      const viewportRect = viewportEl.getBoundingClientRect();
      const tilePlan = planHighFidelityTiles({
        pageRect,
        viewportRect,
        pageNaturalWidth,
        userScale,
        settledRasterScale,
      });
      if (tilePlan.kind === "full-page-sufficient") {
        recordViewerPerfEvent("pdf-fidelity", {
          stage: "full-page-sufficient",
          floorId,
          pageIndex,
          pageKey,
          percentZoom: Math.round(tilePlan.displayedScale * 100),
          displayedScale: roundMetric(tilePlan.displayedScale),
          bestRasterScale: roundMetric(settledRasterScale),
          qualityRatio: roundMetric(tilePlan.baseQualityRatio),
          qualityLabel: qualityLabel(tilePlan.baseQualityRatio),
          tileCount: 0,
        });
        if (highFidelityTilesRef.current.length > 0) {
          updateHighFidelityTiles([]);
        }
        return;
      }
      if (tilePlan.kind === "offscreen") {
        if (highFidelityTilesRef.current.length > 0) {
          updateHighFidelityTiles([]);
        }
        return;
      }

      if (tilePlan.regionKey === lastTileKey) return;
      lastTileKey = tilePlan.regionKey;
      clearPdfHighFidelityTileWork({
        queuedRenders,
        renderTasks,
        reason: "stale-tile-region",
      });

      const tileSpecs = tilePlan.tiles;
      const plannedTileKeys = new Set(tileSpecs.map((tile) => tile.key));
      recordViewerPerfEvent("pdf-fidelity", {
        stage: "tile-plan",
        floorId,
        pageIndex,
        pageKey,
        percentZoom: Math.round(tilePlan.displayedScale * 100),
        displayedScale: roundMetric(tilePlan.displayedScale),
        fullPageRasterScale: roundMetric(settledRasterScale),
        tileRasterScale: roundMetric(tilePlan.tileRasterScale),
        qualityRatio: roundMetric(tilePlan.qualityRatio),
        qualityLabel: qualityLabel(tilePlan.qualityRatio),
        tileCount: tileSpecs.length,
        regionWidthPx: Math.round(tilePlan.regionWidthPx),
        regionHeightPx: Math.round(tilePlan.regionHeightPx),
      });

      if (debugLogs) {
        console.log("[pdf:high-fidelity-tiles:plan]", {
          floorId,
          pageIndex,
          pageKey,
          displayedScale: tilePlan.displayedScale,
          fullPageRasterScale: safeRasterScale,
          tileCount: tileSpecs.length,
          regionWidthPx: Math.round(tilePlan.regionWidthPx),
          regionHeightPx: Math.round(tilePlan.regionHeightPx),
          oldContentVisible: Boolean(
            pageEl.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
          ),
        });
      }

      for (const spec of tileSpecs) {
        const displayedScale = tilePlan.displayedScale;
        const bitmapWidth = spec.bitmapWidth;
        const bitmapHeight = spec.bitmapHeight;
        if (bitmapWidth <= 1 || bitmapHeight <= 1) continue;
        const renderRequest = createPdfHighFidelityRenderRequest({
          spec,
          dpiFactor: PDF_DPI_FACTOR,
        });

        const queuedRender = enqueuePdfRender(
          `tile:${pageKey}:${spec.key}`,
          async () => {
            if (disposed || generation !== tileRenderGenerationRef.current) {
              logPdfRenderQueue(debugLogs, "stale-tile-before-render", {
                pageKey,
              });
              return;
            }
            const canvas = document.createElement("canvas");
            canvas.width = bitmapWidth;
            canvas.height = bitmapHeight;
            const ctx = canvas.getContext("2d", { alpha: false });
            if (!ctx) return;
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, bitmapWidth, bitmapHeight);

            const startedAt = performance.now();
            const oldContentVisible = Boolean(
              pageEl.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
            );
            if (debugLogs) {
              console.log("[pdf:high-fidelity-tile:start]", {
                floorId,
                pageIndex,
                pageKey,
                tileKey: spec.key,
                displayedScale,
                fullPageRasterScale: safeRasterScale,
                tileRasterScale: spec.rasterScale,
                oversample: HIGH_FIDELITY_TILE_OVERSAMPLE,
                bitmapWidth,
                bitmapHeight,
                priority: Math.round(spec.priority),
                oldContentVisible,
              });
            }

            const renderTask = page.render({
              canvasContext: ctx,
              viewport: page.getViewport({
                scale: renderRequest.viewportScale,
              }),
              transform: renderRequest.transform,
            });
            renderTasks.add(renderTask);
            try {
              await renderTask.promise;
            } catch (err) {
              if (disposed || generation !== tileRenderGenerationRef.current) {
                return;
              }
              if (isPdfRenderCancellation(err)) return;
              console.warn("[pdf:high-fidelity-tile:failed]", {
                floorId,
                pageIndex,
                pageKey,
                tileKey: spec.key,
                err,
                oldContentVisible,
              });
              return;
            } finally {
              renderTasks.delete(renderTask);
            }
            if (disposed || generation !== tileRenderGenerationRef.current) {
              return;
            }

            const blob = await canvasToPngBlob(canvas);
            if (!blob) {
              console.warn("[pdf:high-fidelity-tile:failed]", {
                floorId,
                pageIndex,
                pageKey,
                tileKey: spec.key,
                err: "canvas-to-blob-failed",
                oldContentVisible,
              });
              return;
            }
            const objectUrl = URL.createObjectURL(blob);
            if (disposed || generation !== tileRenderGenerationRef.current) {
              URL.revokeObjectURL(objectUrl);
              return;
            }
            const nextTile = createPdfHighFidelityTile({
              spec,
              displayedScale,
              objectUrl,
            });
            updateHighFidelityTiles((prev) => [
              ...prev.filter(
                (tile) =>
                  plannedTileKeys.has(tile.key) && tile.key !== nextTile.key,
              ),
              nextTile,
            ]);
            recordViewerPerfEvent("pdf-fidelity", {
              stage: "tile-complete",
              floorId,
              pageIndex,
              pageKey,
              tileKey: spec.key,
              percentZoom: Math.round(displayedScale * 100),
              displayedScale: roundMetric(displayedScale),
              fullPageRasterScale: roundMetric(safeRasterScale),
              tileRasterScale: roundMetric(spec.rasterScale),
              qualityRatio: roundMetric(
                displayedScale > 0 ? spec.rasterScale / displayedScale : 1,
              ),
              qualityLabel: qualityLabel(
                displayedScale > 0 ? spec.rasterScale / displayedScale : 1,
              ),
              bitmapWidth,
              bitmapHeight,
              renderMs: Math.round((performance.now() - startedAt) * 10) / 10,
            });
            if (debugLogs) {
              console.log("[pdf:high-fidelity-tile:complete]", {
                floorId,
                pageIndex,
                pageKey,
                tileKey: spec.key,
                displayedScale,
                fullPageRasterScale: safeRasterScale,
                tileRasterScale: spec.rasterScale,
                oversample: HIGH_FIDELITY_TILE_OVERSAMPLE,
                bitmapWidth,
                bitmapHeight,
                renderMs:
                  Math.round((performance.now() - startedAt) * 10) / 10,
                oldContentStayedVisible: oldContentVisible,
              });
            }
          },
        );
        queuedRenders.add(queuedRender);
      }
    }

    const removeViewerInteraction = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      onViewerInteraction,
    );
    scheduler.schedule(HIGH_FIDELITY_TILE_DEBOUNCE_MS);

    return () => {
      disposed = true;
      scheduler.dispose();
      removeViewerInteraction();
      clearPdfHighFidelityTileWork({
        queuedRenders,
        renderTasks,
        reason: "tile-effect-cleanup",
      });
    };
  }, [
    debugLogs,
    enabled,
    isActive,
    floorId,
    naturalSize,
    originalSize,
    pageIndex,
    pageKey,
    pageShellRef,
    pdfPageRef,
    safeRasterScale,
    isPageNearViewport,
    shouldRender,
    settledRasterScale,
    userScale,
    updateHighFidelityTiles,
  ]);

  return { highFidelityTiles };
}
