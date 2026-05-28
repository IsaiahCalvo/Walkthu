"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPluginRegistration, type PluginBatchRegistrations } from "@embedpdf/core";
import { EmbedPDF, useCapability, useDocumentState } from "@embedpdf/core/react";
import type { PdfEngine } from "@embedpdf/engines/pdfium";
import { ignore, PdfErrorCode } from "@embedpdf/models";
import {
  DocumentContent,
  DocumentManagerPlugin,
  DocumentManagerPluginPackage,
} from "@embedpdf/plugin-document-manager/react";
import {
  PagePointerProvider,
  InteractionManagerPluginPackage,
} from "@embedpdf/plugin-interaction-manager/react";
import { AnnotationLayer, AnnotationPlugin, AnnotationPluginPackage } from "@embedpdf/plugin-annotation/react";
import { HistoryPluginPackage } from "@embedpdf/plugin-history/react";
import {
  RenderPlugin,
  RenderPluginPackage,
  type RenderCapability,
} from "@embedpdf/plugin-render/react";
import { RotatePlugin, RotatePluginPackage } from "@embedpdf/plugin-rotate/react";
import {
  Scroller,
  ScrollPlugin,
  ScrollPluginPackage,
  ScrollStrategy,
  type RenderPageProps,
  type ScrollMetrics,
} from "@embedpdf/plugin-scroll/react";
import { SelectionPluginPackage } from "@embedpdf/plugin-selection/react";
import { Viewport, ViewportPlugin, ViewportPluginPackage } from "@embedpdf/plugin-viewport/react";
import {
  ZoomMode,
  ZoomPlugin,
  ZoomPluginPackage,
} from "@embedpdf/plugin-zoom/react";

export type EmbedPdfPrototypeProps = {
  backLink?: React.ReactNode;
  documentId: string;
  documentDataBase64?: string;
  documentName: string;
  documentUrl: string;
  floorId: string;
  floorName: string;
  storagePath: string;
  walkthroughId: string;
  walkthroughName: string;
};

type ViewerStatus = {
  page: number;
  totalPages: number;
  zoom: number;
  lastInteractionAt: number;
  fps: number;
  worstFrameMs: number;
  sessionWorstFrameMs: number;
  visiblePages: number[];
  renderedPages: number[];
  documentState: string;
  documentError: string | null;
};

type FrameSpike = {
  ts: string;
  frameMs: number;
  fps: number | null;
  page: number | null;
  visiblePages: number[];
  renderedPages: number[];
};

type EmbedPdfPerfWindow = Window & {
  __walkthroughEmbedPdfPerf?: {
    documentId: string;
    documentName?: string;
    currentFps: number;
    rollingWorstFrameMs: number;
    sessionWorstFrameMs: number;
    frameSpikes: FrameSpike[];
    renderCacheEntries: number;
    updatedAt: string;
  };
};

type RenderCacheEntry = {
  blob: Blob;
  lastUsed: number;
};

type RenderImageQuality = "preview" | "full";
type RenderImageState = {
  quality: RenderImageQuality;
  withAnnotations: boolean;
};
type PrototypeTool = "select" | "pen" | "highlight";
type PrototypeStroke = {
  id: string;
  tool: Extract<PrototypeTool, "pen" | "highlight">;
  points: Array<{ xPct: number; yPct: number }>;
};
type PdfRenderTask = ReturnType<RenderCapability["renderPage"]>;
type QueuedPdfRender = {
  abort: (reason: { code: PdfErrorCode; message: string }) => void;
  abortQueued: () => void;
};

const RENDER_CACHE_MAX = 80;
const ACTIVE_PREVIEW_RENDER_DELAY_MS = 50;
const INACTIVE_PREVIEW_RENDER_DELAY_MS = 650;
const ACTIVE_HIGH_FIDELITY_RENDER_DELAY_MS = 120;
const SETTLED_HIGH_FIDELITY_RENDER_DELAY_MS = 320;
const LOW_ZOOM_FULL_RENDER_THRESHOLD = 0.25;
const LOW_ZOOM_INTERACTIVE_LAYER_THRESHOLD = 0.35;
const INTERACTIVE_LAYER_IDLE_DELAY_MS = 1000;
const WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.001;
const WHEEL_ZOOM_SENSITIVITY_PINCH = 0.003;
const PINCH_DELTA_THRESHOLD = 50;
const ACTIVE_INTERACTION_PREVIEW_DELAY_MS = 260;
const PREFETCH_PAGE_DISTANCE = 8;
const SCROLLER_BUFFER_SIZE = 6;
const MAX_PARALLEL_RENDER_TASKS = 1;
const renderCache = new Map<string, RenderCacheEntry>();
const prototypeStrokes = new Map<string, PrototypeStroke[]>();
const zoomPageStabilization = new Map<string, { holdUntil: number }>();
const renderQueue: Array<{
  id: string;
  documentId: string;
  label: "preview" | "full";
  pageIndex: number;
  start: () => PdfRenderTask | null;
  priority: number;
  aborted: boolean;
}> = [];
const activeRenderTasks = new Map<string, PdfRenderTask>();

function destroyPdfiumEngine(engine: PdfEngine<Blob> | null) {
  if (!engine) return;
  engine.closeAllDocuments?.().wait(() => {
    engine.destroy?.();
  }, ignore);
}

function usePrototypePdfiumEngine({
  wasmUrl,
  worker = true,
}: {
  wasmUrl: string;
  worker?: boolean;
}) {
  const generationRef = useRef(0);
  const [engine, setEngine] = useState<PdfEngine<Blob> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    let disposed = false;
    let createdEngine: PdfEngine<Blob> | null = null;

    queueMicrotask(() => {
      if (disposed || generationRef.current !== generation) return;
      setEngine(null);
      setError(null);
      setIsLoading(true);
    });

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const pdfiumModule = worker
            ? await import("@embedpdf/engines/pdfium-worker-engine")
            : await import("@embedpdf/engines/pdfium-direct-engine");
          const nextEngine = await pdfiumModule.createPdfiumEngine(wasmUrl);
          createdEngine = nextEngine;

          if (disposed || generationRef.current !== generation) {
            destroyPdfiumEngine(nextEngine);
            return;
          }

          setEngine(nextEngine);
          setIsLoading(false);
        } catch (caughtError) {
          if (disposed || generationRef.current !== generation) return;
          setError(caughtError instanceof Error ? caughtError : new Error(String(caughtError)));
          setIsLoading(false);
        }
      })();
    }, 0);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      destroyPdfiumEngine(createdEngine);
    };
  }, [wasmUrl, worker]);

  return { engine, isLoading, error };
}

function pumpRenderQueue() {
  while (activeRenderTasks.size < MAX_PARALLEL_RENDER_TASKS) {
    renderQueue.sort((a, b) => a.priority - b.priority);
    const job = renderQueue.shift();
    if (!job) return;
    if (job.aborted) continue;

    const task = job.start();
    if (task) {
      activeRenderTasks.set(job.id, task);
      continue;
    }
  }
}

function enqueuePdfRender({
  documentId,
  id,
  label,
  pageIndex,
  priority,
  start,
}: {
  documentId: string;
  id: string;
  label: "preview" | "full";
  pageIndex: number;
  priority: number;
  start: (finish: () => void) => PdfRenderTask | null;
}): QueuedPdfRender {
  if (label === "full") {
    for (let index = renderQueue.length - 1; index >= 0; index -= 1) {
      const queued = renderQueue[index];
      if (
        queued.documentId === documentId &&
        queued.pageIndex === pageIndex &&
        queued.label === "preview"
      ) {
        queued.aborted = true;
        renderQueue.splice(index, 1);
      }
    }
  }

  for (let index = renderQueue.length - 1; index >= 0; index -= 1) {
    if (renderQueue[index].id === id) {
      renderQueue.splice(index, 1);
    }
  }

  const job = {
    id,
    documentId,
    label,
    pageIndex,
    priority,
    aborted: false,
    start: () => start(() => {
      activeRenderTasks.delete(id);
      queueMicrotask(pumpRenderQueue);
    }),
  };
  renderQueue.push(job);
  queueMicrotask(pumpRenderQueue);

  return {
    abortQueued: () => {
      if (job.aborted) return;
      const queuedIndex = renderQueue.findIndex((queuedJob) => queuedJob.id === id);
      if (queuedIndex >= 0) {
        job.aborted = true;
        renderQueue.splice(queuedIndex, 1);
      }
    },
    abort: (reason) => {
      if (job.aborted) return;
      job.aborted = true;
      const queuedIndex = renderQueue.findIndex((queuedJob) => queuedJob.id === id);
      if (queuedIndex >= 0) {
        renderQueue.splice(queuedIndex, 1);
        return;
      }
      activeRenderTasks.get(id)?.abort(reason);
    },
  };
}

function getRenderCacheKey({
  documentId,
  pageIndex,
  rotation,
  scale,
  dpr,
  withAnnotations,
}: {
  documentId: string;
  pageIndex: number;
  rotation: number;
  scale: number;
  dpr: number;
  withAnnotations: boolean;
}) {
  return [
    documentId,
    pageIndex,
    rotation,
    Math.round(scale * 1000) / 1000,
    Math.round(dpr * 100) / 100,
    withAnnotations ? "ann" : "base",
  ].join(":");
}

function pruneRenderCache() {
  if (renderCache.size <= RENDER_CACHE_MAX) return;
  const entries = Array.from(renderCache.entries())
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [key] of entries.slice(0, Math.max(0, renderCache.size - RENDER_CACHE_MAX))) {
    renderCache.delete(key);
  }
}

function getPreviewRenderScale(scale: number) {
  return Math.max(0.1, Math.min(0.9, Math.floor(scale * 10) / 10));
}

function decodeImageUrl(url: string) {
  const image = new Image();
  image.src = url;
  if (typeof image.decode === "function") {
    return image.decode().catch(() => undefined);
  }
  return new Promise<void>((resolve) => {
    image.onload = () => resolve();
    image.onerror = () => resolve();
  });
}

function getScrollableViewportElement(root: HTMLElement | null) {
  if (!root) return null;
  const candidates = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  return candidates.find((element) => (
    element.scrollHeight > element.clientHeight + 2 ||
    element.scrollWidth > element.clientWidth + 2
  )) ?? root;
}

function logPrototype(event: string, payload: Record<string, unknown>) {
  console.log(`[embedpdf:${event}]`, JSON.stringify(payload));
}

function renderErrorPayload(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ?? null,
    };
  }

  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    let json: string | null = null;
    try {
      json = JSON.stringify(record);
    } catch {
      json = null;
    }
    return {
      code: record.code ?? null,
      name: record.name ? String(record.name) : null,
      message: record.message ? String(record.message) : json ?? Object.prototype.toString.call(error),
      details: json,
    };
  }

  return {
    code: null,
    message: String(error),
  };
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function stabilizePageDuringZoom(documentId: string, durationMs = 450) {
  zoomPageStabilization.set(documentId, {
    holdUntil: performance.now() + durationMs,
  });
}

function getZoomStabilizationDelayMs(documentId: string) {
  const stabilization = zoomPageStabilization.get(documentId);
  if (!stabilization) return 0;
  return Math.max(0, stabilization.holdUntil - performance.now());
}

function countVisibleCompletePagePlaceholders() {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-render-quality="pending-complete"]'))
    .filter((element) => {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity) !== 0
      );
    }).length;
}

function base64ToArrayBuffer(value: string) {
  const binary =
    typeof window === "undefined"
      ? Buffer.from(value, "base64").toString("binary")
      : window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function PrototypeTelemetry({
  documentId,
  documentName,
  documentUrl,
  floorId,
  floorName,
  storagePath,
  walkthroughId,
  walkthroughName,
  onStatus,
}: EmbedPdfPrototypeProps & {
  onStatus: (status: Partial<ViewerStatus>) => void;
}) {
  const documentManager = useCapability<DocumentManagerPlugin>(DocumentManagerPlugin.id);
  const scroll = useCapability<ScrollPlugin>(ScrollPlugin.id);
  const zoom = useCapability<ZoomPlugin>(ZoomPlugin.id);
  const rotate = useCapability<RotatePlugin>(RotatePlugin.id);
  const annotation = useCapability<AnnotationPlugin>(AnnotationPlugin.id);
  const latestMetricsRef = useRef<ScrollMetrics | null>(null);
  const latestPageRef = useRef<number | null>(null);
  const pendingZoomPageRef = useRef<{
    documentId: string;
    pageNumber: number;
    totalPages: number;
  } | null>(null);
  const pendingZoomPageTimerRef = useRef<number | null>(null);
  const latestScrollOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const sessionWorstFrameMsRef = useRef(0);
  const frameSpikesRef = useRef<FrameSpike[]>([]);

  useEffect(() => {
    logPrototype("active-document", {
      walkthroughId,
      walkthroughName,
      floorId,
      floorName,
      documentId,
      documentName,
      documentUrl,
      storagePath,
    });
  }, [
    documentId,
    documentName,
    documentUrl,
    floorId,
    floorName,
    storagePath,
    walkthroughId,
    walkthroughName,
  ]);

  useEffect(() => {
    let canceled = false;
    fetch(documentUrl, {
      method: "HEAD",
      credentials: "include",
    })
      .then((response) => {
        if (canceled) return;
        logPrototype("document-head", {
          documentId,
          documentName,
          documentUrl,
          status: response.status,
          ok: response.ok,
          contentLength: response.headers.get("content-length"),
          acceptRanges: response.headers.get("accept-ranges"),
          contentType: response.headers.get("content-type"),
        });
      })
      .catch((fetchError) => {
        if (canceled) return;
        logPrototype("document-head-error", {
          documentId,
          documentName,
          documentUrl,
          error: renderErrorPayload(fetchError),
        });
      });
    return () => {
      canceled = true;
    };
  }, [documentId, documentName, documentUrl]);

  useEffect(() => {
    const capability = documentManager.provides;
    if (!capability) return;
    return capability.onActiveDocumentChanged((event) => {
      logPrototype("document-switch", {
        previousDocumentId: event.previousDocumentId,
        currentDocumentId: event.currentDocumentId,
      });
    });
  }, [documentManager.provides]);

  useEffect(() => {
    const capability = scroll.provides;
    if (!capability) return;
    const applyPageChange = (
      eventDocumentId: string,
      previousPage: number | null,
      pageNumber: number,
      totalPages: number,
    ) => {
      latestPageRef.current = pageNumber;
      logPrototype("page-change", {
        documentId: eventDocumentId,
        previousPage,
        page: pageNumber,
        totalPages,
        zoom: zoom.provides?.forDocument(documentId).getState().currentZoomLevel ?? null,
        visiblePages: latestMetricsRef.current?.visiblePages ?? [],
        renderedPages: latestMetricsRef.current?.renderedPageIndexes.map((pageIndex) => pageIndex + 1) ?? [],
      });
      onStatus({
        page: pageNumber,
        totalPages,
        lastInteractionAt: performance.now(),
      });
    };
    const offPage = capability.onPageChange((event) => {
      const previousPage = latestPageRef.current;
      const stabilization = zoomPageStabilization.get(event.documentId);
      if (
        stabilization &&
        performance.now() <= stabilization.holdUntil &&
        previousPage &&
        event.pageNumber !== previousPage
      ) {
        pendingZoomPageRef.current = {
          documentId: event.documentId,
          pageNumber: event.pageNumber,
          totalPages: event.totalPages,
        };
        if (pendingZoomPageTimerRef.current !== null) {
          window.clearTimeout(pendingZoomPageTimerRef.current);
        }
        pendingZoomPageTimerRef.current = window.setTimeout(() => {
          pendingZoomPageTimerRef.current = null;
          const pending = pendingZoomPageRef.current;
          pendingZoomPageRef.current = null;
          if (!pending) return;
          const latestPage = latestPageRef.current;
          if (latestPage === pending.pageNumber) return;
          applyPageChange(
            pending.documentId,
            latestPage,
            pending.pageNumber,
            pending.totalPages,
          );
        }, Math.max(0, stabilization.holdUntil - performance.now()) + 80);
        return;
      }
      pendingZoomPageRef.current = null;
      if (pendingZoomPageTimerRef.current !== null) {
        window.clearTimeout(pendingZoomPageTimerRef.current);
        pendingZoomPageTimerRef.current = null;
      }
      applyPageChange(event.documentId, previousPage, event.pageNumber, event.totalPages);
    });
    const offScroll = capability.onScroll((event) => {
      const previousOffset = latestScrollOffsetRef.current;
      const nextOffset = event.metrics.scrollOffset;
      latestScrollOffsetRef.current = nextOffset;
      latestMetricsRef.current = event.metrics;
      logPrototype("scroll", {
        documentId: event.documentId,
        page: event.metrics.currentPage,
        deltaX: previousOffset ? Math.round(nextOffset.x - previousOffset.x) : 0,
        deltaY: previousOffset ? Math.round(nextOffset.y - previousOffset.y) : 0,
        scrollLeft: Math.round(nextOffset.x),
        scrollTop: Math.round(nextOffset.y),
        visiblePages: event.metrics.visiblePages,
        renderedPages: event.metrics.renderedPageIndexes.map((pageIndex) => pageIndex + 1),
      });
      const stabilization = zoomPageStabilization.get(event.documentId);
      const stablePage =
        stabilization && performance.now() <= stabilization.holdUntil
          ? latestPageRef.current ?? event.metrics.currentPage
          : event.metrics.currentPage;
      onStatus({
        page: stablePage,
        visiblePages: event.metrics.visiblePages,
        renderedPages: event.metrics.renderedPageIndexes.map((pageIndex) => pageIndex + 1),
        lastInteractionAt: performance.now(),
      });
    });
    const offLayout = capability.onLayoutReady((event) => {
      latestPageRef.current = event.pageNumber;
      logPrototype("layout-ready", {
        documentId: event.documentId,
        isInitial: event.isInitial,
        page: event.pageNumber,
        totalPages: event.totalPages,
      });
      onStatus({ page: event.pageNumber, totalPages: event.totalPages });
    });
    return () => {
      if (pendingZoomPageTimerRef.current !== null) {
        window.clearTimeout(pendingZoomPageTimerRef.current);
        pendingZoomPageTimerRef.current = null;
      }
      offPage();
      offScroll();
      offLayout();
    };
  }, [documentId, onStatus, scroll.provides, zoom.provides]);

  useEffect(() => {
    const capability = zoom.provides;
    if (!capability) return;
    return capability.onZoomChange((event) => {
      logPrototype("zoom-change", {
        documentId: event.documentId,
        oldZoom: event.oldZoom,
        newZoom: event.newZoom,
        level: event.level,
        center: event.center,
        viewportScrollLeft: event.viewport.scrollLeft,
        viewportScrollTop: event.viewport.scrollTop,
        viewportClientWidth: event.viewport.clientWidth,
        viewportClientHeight: event.viewport.clientHeight,
        desiredScrollLeft: event.desiredScrollLeft,
        desiredScrollTop: event.desiredScrollTop,
      });
      onStatus({ zoom: event.newZoom, lastInteractionAt: performance.now() });
    });
  }, [onStatus, zoom.provides]);

  useEffect(() => {
    const capability = rotate.provides;
    if (!capability) return;
    return capability.onRotateChange((event) => {
      logPrototype("rotate-change", {
        documentId: event.documentId,
        rotation: event.rotation,
      });
    });
  }, [rotate.provides]);

  useEffect(() => {
    const capability = annotation.provides;
    if (!capability) return;
    return capability.onAnnotationEvent((event) => {
      if (event.documentId === documentId && event.type === "loaded") {
        const scope = capability.forDocument(documentId);
        const bakedAnnotations = scope
          .getAnnotations()
          .filter((trackedAnnotation) => trackedAnnotation.commitState === "synced");

        for (const trackedAnnotation of bakedAnnotations) {
          scope.purgeAnnotation(
            trackedAnnotation.object.pageIndex,
            String(trackedAnnotation.object.id),
          );
        }

        logPrototype("baked-pdf-annotations", {
          documentId,
          total: event.total,
          purgedFromOverlay: bakedAnnotations.length,
        });
      }

      logPrototype("annotation", {
        type: event.type,
        documentId: event.documentId,
        pageIndex: "pageIndex" in event ? event.pageIndex : null,
        committed: "committed" in event ? event.committed : null,
      });
    });
  }, [annotation.provides, documentId]);

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let worstFrameMs = 0;
    let lastFrame = performance.now();
    let lastLog = lastFrame;

    const tick = (now: number) => {
      const delta = now - lastFrame;
      lastFrame = now;
      if (delta > 1000) {
        logPrototype("fps-sample-reset", {
          documentId,
          reason: "raf-paused",
          deltaMs: Math.round(delta),
        });
        frames = 0;
        worstFrameMs = 0;
        lastLog = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      frames += 1;
      worstFrameMs = Math.max(worstFrameMs, delta);

      if (now - lastLog >= 1000) {
        const seconds = (now - lastLog) / 1000;
        const fps = Math.round(frames / seconds);
        const metrics = latestMetricsRef.current;
        if (!metrics?.currentPage) {
          frames = 0;
          worstFrameMs = 0;
          lastLog = now;
          rafId = requestAnimationFrame(tick);
          return;
        }
        const roundedWorstFrameMs = Math.round(worstFrameMs);
        if (roundedWorstFrameMs > sessionWorstFrameMsRef.current) {
          sessionWorstFrameMsRef.current = roundedWorstFrameMs;
          if (roundedWorstFrameMs >= 50) {
            frameSpikesRef.current = [
              ...frameSpikesRef.current.slice(-49),
              {
                ts: new Date().toISOString(),
                frameMs: roundedWorstFrameMs,
                fps,
                page: metrics?.currentPage ?? null,
                visiblePages: metrics?.visiblePages ?? [],
                renderedPages: metrics?.renderedPageIndexes.map((pageIndex) => pageIndex + 1) ?? [],
              },
            ];
            logPrototype("frame-spike", {
              documentId,
              thresholdMs: 50,
              over100: roundedWorstFrameMs >= 100,
              frameMs: roundedWorstFrameMs,
              sessionWorstFrameMs: sessionWorstFrameMsRef.current,
              currentPage: metrics?.currentPage ?? null,
              visiblePages: metrics?.visiblePages ?? [],
              renderedPages: metrics?.renderedPageIndexes.map((pageIndex) => pageIndex + 1) ?? [],
            });
            if (roundedWorstFrameMs >= 100) {
              logPrototype("frame-spike-over-100", {
                documentId,
                thresholdMs: 100,
                frameMs: roundedWorstFrameMs,
                sessionWorstFrameMs: sessionWorstFrameMsRef.current,
                currentPage: metrics?.currentPage ?? null,
                visiblePages: metrics?.visiblePages ?? [],
                renderedPages: metrics?.renderedPageIndexes.map((pageIndex) => pageIndex + 1) ?? [],
              });
            }
          }
        }
        (window as EmbedPdfPerfWindow).__walkthroughEmbedPdfPerf = {
          documentId,
          documentName,
          currentFps: fps,
          rollingWorstFrameMs: roundedWorstFrameMs,
          sessionWorstFrameMs: sessionWorstFrameMsRef.current,
          frameSpikes: frameSpikesRef.current,
          renderCacheEntries: renderCache.size,
          updatedAt: new Date().toISOString(),
        };
        const payload = {
          documentId,
          documentName,
          fps,
          worstFrameMs: roundedWorstFrameMs,
          sessionWorstFrameMs: sessionWorstFrameMsRef.current,
          currentPage: metrics?.currentPage ?? null,
          visiblePages: metrics?.visiblePages ?? [],
          renderedPages: metrics?.renderedPageIndexes.map((pageIndex) => pageIndex + 1) ?? [],
          renderCacheEntries: renderCache.size,
        };
        logPrototype("fps", payload);
        onStatus({
          fps,
          worstFrameMs: payload.worstFrameMs,
          sessionWorstFrameMs: payload.sessionWorstFrameMs,
          page: metrics?.currentPage,
          visiblePages: metrics?.visiblePages,
          renderedPages: metrics?.renderedPageIndexes.map((pageIndex) => pageIndex + 1),
        });
        frames = 0;
        worstFrameMs = 0;
        lastLog = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [documentId, documentName, onStatus]);

  return null;
}

function PrototypeViewportInput({
  documentId,
  viewportRef,
}: {
  documentId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  const zoom = useCapability<ZoomPlugin>(ZoomPlugin.id);
  const viewport = useCapability<ViewportPlugin>(ViewportPlugin.id);

  useEffect(() => {
    const root = viewportRef.current;
    if (!root) return;

    let rafId = 0;
    let pendingX = 0;
    let pendingY = 0;

    const flushScroll = () => {
      const container = getScrollableViewportElement(root);
      rafId = 0;
      if (!container || (!pendingX && !pendingY)) return;
      container.scrollLeft += pendingX;
      container.scrollTop += pendingY;
      logPrototype("diagonal-scroll", {
        documentId,
        deltaX: Math.round(pendingX),
        deltaY: Math.round(pendingY),
        scrollLeft: Math.round(container.scrollLeft),
        scrollTop: Math.round(container.scrollTop),
        scrollWidth: Math.round(container.scrollWidth),
        scrollHeight: Math.round(container.scrollHeight),
        clientWidth: Math.round(container.clientWidth),
        clientHeight: Math.round(container.clientHeight),
      });
      pendingX = 0;
      pendingY = 0;
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) < 1 || Math.abs(event.deltaY) < 1) return;

      event.preventDefault();
      event.stopPropagation();
      pendingX += event.deltaX;
      pendingY += event.deltaY;
      if (!rafId) rafId = requestAnimationFrame(flushScroll);
    };

    root.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => {
      root.removeEventListener("wheel", onWheel, { capture: true });
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [documentId, viewportRef]);

  useEffect(() => {
    const container = getScrollableViewportElement(viewportRef.current);
    const zoomCapability = zoom.provides;
    if (!container || !zoomCapability) return;

    const getCenter = (event?: WheelEvent) => {
      const metrics = viewport.provides?.forDocument(documentId).getMetrics();
      const rect = container.getBoundingClientRect();
      if (!metrics) {
        return {
          vx: event ? event.clientX - rect.left : rect.width / 2,
          vy: event ? event.clientY - rect.top : rect.height / 2,
        };
      }
      return {
        vx: Math.max(0, Math.min(metrics.clientWidth, event ? event.clientX - rect.left : metrics.clientWidth / 2)),
        vy: Math.max(0, Math.min(metrics.clientHeight, event ? event.clientY - rect.top : metrics.clientHeight / 2)),
      };
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const currentContainer = getScrollableViewportElement(viewportRef.current);
      if (!currentContainer) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey && (event.key.toLowerCase() === "l" || event.code === "KeyL")) return;

      const key = event.key.toLowerCase();
      const isZoomIn = key === "+" || key === "=";
      const isZoomOut = key === "-";
      const isReset = key === "0";
      if (!isZoomIn && !isZoomOut && !isReset) return;
      if (!currentContainer.contains(document.activeElement)) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      const scope = zoomCapability.forDocument(documentId);
      if (isZoomIn) scope.requestZoomBy(0.15, getCenter());
      if (isZoomOut) scope.requestZoomBy(-0.15, getCenter());
      if (isReset) scope.requestZoom(ZoomMode.FitWidth);
      logPrototype("browser-zoom-blocked", {
        documentId,
        input: "keyboard",
        key: event.key,
      });
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [documentId, viewport.provides, viewportRef, zoom.provides]);

  return null;
}

function PrototypeSmoothZoomGesture({
  children,
  documentId,
}: {
  children: React.ReactNode;
  documentId: string;
}) {
  const zoom = useCapability<ZoomPlugin>(ZoomPlugin.id);
  const scroll = useCapability<ScrollPlugin>(ScrollPlugin.id);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = wrapperRef.current;
    const zoomCapability = zoom.provides;
    const scrollCapability = scroll.provides;
    const container = element?.parentElement;
    if (!element || !container || !zoomCapability) return;

    const scope = zoomCapability.forDocument(documentId);
    let pendingFactor = 1;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let zoomRafId: number | null = null;
    let applyLogCounter = 0;

    const applyPendingZoom = () => {
      zoomRafId = null;
      if (pendingFactor === 1) return;

      const factor = pendingFactor;
      const clientX = pendingClientX;
      const clientY = pendingClientY;
      pendingFactor = 1;

      const rect = container.getBoundingClientRect();
      const vx = clientX - rect.left;
      const vy = clientY - rect.top;
      const previousZoom = scope.getState().currentZoomLevel;
      const nextZoom = clampNumber(previousZoom * factor, 0.1, 8);
      const delta = nextZoom - previousZoom;
      if (Math.abs(delta) < 0.001) return;

      const scrollLeftBefore = container.scrollLeft;
      const scrollTopBefore = container.scrollTop;
      const metricsBefore = scrollCapability?.getMetrics();
      stabilizePageDuringZoom(documentId, 450);
      scope.requestZoomBy(delta, { vx, vy });

      window.requestAnimationFrame(() => {
        const metricsAfter = scrollCapability?.getMetrics();
        const scrollLeftAfter = container.scrollLeft;
        const scrollTopAfter = container.scrollTop;
        logPrototype("zoom-gesture-apply", {
          documentId,
          source: "native-raf-wheel",
          previousZoom,
          nextZoom,
          delta,
          factor,
          center: {
            vx: Math.round(vx),
            vy: Math.round(vy),
          },
          scrollLeftBefore,
          scrollTopBefore,
          scrollLeftAfter,
          scrollTopAfter,
          scrollDeltaX: Math.round(scrollLeftAfter - scrollLeftBefore),
          scrollDeltaY: Math.round(scrollTopAfter - scrollTopBefore),
          pageChanged:
            metricsBefore?.currentPage !== undefined &&
            metricsAfter?.currentPage !== undefined &&
            metricsBefore.currentPage !== metricsAfter.currentPage,
          currentPageBefore: metricsBefore?.currentPage ?? null,
          currentPageAfter: metricsAfter?.currentPage ?? null,
          visiblePagesAfter: metricsAfter?.visiblePages ?? [],
        });
      });

      if (applyLogCounter++ % 10 === 0) {
        logPrototype("zoom-gesture-frame", {
          documentId,
          source: "native-raf-wheel",
          previousZoom,
          nextZoom,
          factor,
          visibleCompletePagePlaceholders: countVisibleCompletePagePlaceholders(),
        });
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;

      event.preventDefault();
      event.stopPropagation();
      const isPinch = Math.abs(event.deltaY) < PINCH_DELTA_THRESHOLD;
      const sensitivity = isPinch
        ? WHEEL_ZOOM_SENSITIVITY_PINCH
        : WHEEL_ZOOM_SENSITIVITY_MOUSE;
      const factor = Math.exp(-event.deltaY * sensitivity);
      pendingFactor *= factor;
      pendingClientX = event.clientX;
      pendingClientY = event.clientY;
      logPrototype("browser-zoom-blocked", {
        documentId,
        input: "ctrl-wheel",
        source: "native-raf-wheel",
        prevented: true,
        gesture: isPinch ? "pinch" : "wheel",
        deltaY: event.deltaY,
        factor,
      });
      if (zoomRafId === null) {
        zoomRafId = window.requestAnimationFrame(applyPendingZoom);
      }
    };

    container.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", onWheel);
      if (zoomRafId !== null) window.cancelAnimationFrame(zoomRafId);
    };
  }, [documentId, scroll.provides, zoom.provides]);

  return (
    <div ref={wrapperRef} className="inline-block">
      {children}
    </div>
  );
}

function PrototypeControls({
  documentId,
  onToolChange,
}: {
  documentId: string;
  onToolChange: (tool: PrototypeTool) => void;
}) {
  const zoom = useCapability<ZoomPlugin>(ZoomPlugin.id);
  const scroll = useCapability<ScrollPlugin>(ScrollPlugin.id);
  const rotate = useCapability<RotatePlugin>(RotatePlugin.id);
  const annotation = useCapability<AnnotationPlugin>(AnnotationPlugin.id);
  const buttonClass =
    "h-8 whitespace-nowrap rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]";

  return (
    <div
      data-testid="embedpdf-prototype-toolbar"
      className="flex h-11 flex-nowrap items-center gap-2 overflow-x-auto border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3"
    >
      <button
        data-testid="embedpdf-zoom-out"
        className={buttonClass}
        onClick={() => {
          stabilizePageDuringZoom(documentId, 700);
          zoom.provides?.zoomOut();
        }}
      >
        Zoom out
      </button>
      <button
        data-testid="embedpdf-zoom-in"
        className={buttonClass}
        onClick={() => {
          stabilizePageDuringZoom(documentId, 700);
          zoom.provides?.zoomIn();
        }}
      >
        Zoom in
      </button>
      <button
        data-testid="embedpdf-fit-width"
        className={buttonClass}
        onClick={() => {
          stabilizePageDuringZoom(documentId, 700);
          zoom.provides?.requestZoom(ZoomMode.FitWidth);
        }}
      >
        Fit width
      </button>
      <button
        data-testid="embedpdf-fit-page"
        className={buttonClass}
        onClick={() => {
          stabilizePageDuringZoom(documentId, 700);
          zoom.provides?.requestZoom(ZoomMode.FitPage);
        }}
      >
        Fit page
      </button>
      <button data-testid="embedpdf-prev-page" className={buttonClass} onClick={() => scroll.provides?.scrollToPreviousPage("smooth")}>
        Prev
      </button>
      <button data-testid="embedpdf-next-page" className={buttonClass} onClick={() => scroll.provides?.scrollToNextPage("smooth")}>
        Next
      </button>
      <button data-testid="embedpdf-rotate" className={buttonClass} onClick={() => rotate.provides?.forDocument(documentId).rotateForward()}>
        Rotate
      </button>
      <button
        data-testid="embedpdf-select-tool"
        className={buttonClass}
        onClick={() => {
          annotation.provides?.setActiveTool(null);
          onToolChange("select");
        }}
      >
        Select
      </button>
      <button
        data-testid="embedpdf-pen-tool"
        className={buttonClass}
        onClick={() => {
          annotation.provides?.setActiveTool("ink");
          onToolChange("pen");
        }}
      >
        Pen
      </button>
      <button
        data-testid="embedpdf-highlight-tool"
        className={buttonClass}
        onClick={() => {
          annotation.provides?.setActiveTool("inkHighlighter");
          onToolChange("highlight");
        }}
      >
        Highlight
      </button>
    </div>
  );
}

function PrototypeRenderLayer({
  activePageNumber,
  documentId,
  lastInteractionAt,
  pageIndex,
  rotation,
}: {
  activePageNumber: number;
  documentId: string;
  lastInteractionAt: number;
  pageIndex: number;
  rotation: number;
}) {
  const render = useCapability<RenderPlugin>(RenderPlugin.id);
  const documentState = useDocumentState(documentId);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageQuality, setImageQuality] = useState<RenderImageQuality | null>(null);
  const [imageHasAnnotations, setImageHasAnnotations] = useState(false);
  const [imagePaintNonce, setImagePaintNonce] = useState(0);
  const urlRef = useRef<string | null>(null);
  const imageStateRef = useRef<RenderImageState | null>(null);
  const firstPaintLoggedRef = useRef(false);
  const firstAnnotationPaintLoggedRef = useRef(false);
  const pendingVisibleLoggedRef = useRef(false);
  const scale = documentState?.scale ?? 1;
  const isActivePage = activePageNumber === pageIndex + 1;
  const pageDistance = Math.abs(activePageNumber - (pageIndex + 1));
  const isHighZoom = scale >= 3;
  const shouldRenderPreview = pageDistance <= (isHighZoom ? 2 : PREFETCH_PAGE_DISTANCE);
  const shouldRenderFull =
    scale >= LOW_ZOOM_FULL_RENDER_THRESHOLD && (isHighZoom ? isActivePage : pageDistance <= 1);

  useEffect(() => {
    return () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
      imageStateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const renderProvides = render.provides;
    if (!renderProvides) return;
    if (!shouldRenderPreview && !shouldRenderFull) {
      logPrototype("render-skip", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        activePageNumber,
        pageDistance,
        reason: "outside-active-window",
        hasExistingImage: Boolean(urlRef.current),
      });
      return;
    }

    let canceled = false;
    let previewTask: QueuedPdfRender | null = null;
    let fullTask: QueuedPdfRender | null = null;
    let previewRenderTimer: number | null = null;
    let fullRenderTimer: number | null = null;
    const fullDpr = 1;
    const previewDpr = 0.25;
    const previewScale = getPreviewRenderScale(scale);
    const interactionAgeMs = Math.max(0, performance.now() - lastInteractionAt);
    const isActiveInteraction = interactionAgeMs < ACTIVE_INTERACTION_PREVIEW_DELAY_MS;
    const zoomHoldDelayMs = getZoomStabilizationDelayMs(documentId);

    if (!isActiveInteraction || isActivePage) {
      logPrototype("page-visible-start", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        activePageNumber,
        pageDistance,
        scale,
        hasExistingCompleteImage: Boolean(urlRef.current && imageStateRef.current?.withAnnotations),
      });
    }

    const setBlobUrl = (blob: Blob, quality: RenderImageQuality, withAnnotations: boolean) => {
      if (!withAnnotations) {
        logPrototype("incomplete-page-blocked", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          activePageNumber,
          quality,
          reason: "base-only-render-not-allowed",
          retainedCompleteImage: Boolean(urlRef.current && imageStateRef.current?.withAnnotations),
        });
        return;
      }
      if (quality === "preview" && imageStateRef.current?.quality === "full") {
        logPrototype("stale-complete-page-retained", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          activePageNumber,
          reason: "keeping-existing-full-annotation-image",
        });
        return;
      }
      if (quality === "preview" && scale < LOW_ZOOM_FULL_RENDER_THRESHOLD && imageStateRef.current?.withAnnotations) {
        logPrototype("stale-complete-page-retained", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          activePageNumber,
          reason: "keeping-existing-low-zoom-image",
          scale,
        });
        return;
      }
      const nextUrl = URL.createObjectURL(blob);
      void decodeImageUrl(nextUrl).then(() => queueMicrotask(() => {
        if (canceled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        if (quality === "preview" && imageStateRef.current?.quality === "full") {
          URL.revokeObjectURL(nextUrl);
          logPrototype("stale-complete-page-retained", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            reason: "keeping-existing-full-annotation-image",
          });
          return;
        }
        if (quality === "preview" && scale < LOW_ZOOM_FULL_RENDER_THRESHOLD && imageStateRef.current?.withAnnotations) {
          URL.revokeObjectURL(nextUrl);
          logPrototype("stale-complete-page-retained", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            reason: "keeping-existing-low-zoom-image",
            scale,
          });
          return;
        }
        const previousUrl = urlRef.current;
        setImageUrl(nextUrl);
        urlRef.current = nextUrl;
        imageStateRef.current = { quality, withAnnotations };
        setImageQuality(quality);
        setImageHasAnnotations(withAnnotations);
        setImagePaintNonce((nonce) => nonce + 1);
        if (previousUrl) URL.revokeObjectURL(previousUrl);
      }));
    };

    const renderFromCacheOrStart = ({
      label,
      dpr,
      renderScale,
      withAnnotations,
      onDone,
    }: {
      label: "preview" | "full";
      dpr: number;
      renderScale: number;
      withAnnotations: boolean;
      onDone: (blob: Blob, durationMs: number, cacheHit: boolean) => void;
    }) => {
      const cacheKey = getRenderCacheKey({
        documentId,
        pageIndex,
        rotation,
        scale: renderScale,
        dpr,
        withAnnotations,
      });
      const cached = renderCache.get(cacheKey);
      const renderStartedAt = performance.now();
      if (cached) {
        cached.lastUsed = performance.now();
        onDone(cached.blob, Math.round(performance.now() - renderStartedAt), true);
        if (withAnnotations) {
          logPrototype("complete-page-composite-ready", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            label,
            activePageNumber,
            scale,
            renderScale,
            durationMs: Math.round(performance.now() - renderStartedAt),
            cacheHit: true,
          });
        }
        logPrototype("render-cache-hit", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          label,
          activePageNumber,
          isActivePage,
          rotation,
          scale,
          renderScale,
          dpr,
          withAnnotations,
          blobSize: cached.blob.size,
          durationMs: Math.round(performance.now() - renderStartedAt),
        });
        return null;
      }

      logPrototype("base-page-render-start", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        label,
        activePageNumber,
        isActivePage,
        rotation,
        scale,
        renderScale,
        dpr,
        withAnnotations,
        mode: withAnnotations ? "complete-composite" : "base-only",
      });
      logPrototype(withAnnotations ? "annotation-render-start" : "base-page-render-start", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        label,
        activePageNumber,
        isActivePage,
        rotation,
        scale,
        renderScale,
        dpr,
        withAnnotations,
      });
      logPrototype("render-cache-miss", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        label,
        activePageNumber,
        isActivePage,
        rotation,
        scale,
        renderScale,
        dpr,
        withAnnotations,
        cacheMiss: true,
      });

      return enqueuePdfRender({
        documentId,
        id: cacheKey,
        label,
        pageIndex,
        priority:
          (isActivePage ? 0 : pageDistance <= 1 ? 1 : 10 + pageDistance) +
          (label === "full" ? 0 : 2),
        start: (finish) => {
          if (canceled) {
            finish();
            return null;
          }

          logPrototype("render-start", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            label,
            activePageNumber,
            isActivePage,
            rotation,
            scale,
            renderScale,
            dpr,
            withAnnotations,
          });

          let task: PdfRenderTask;
          try {
            task = renderProvides.forDocument(documentId).renderPage({
              pageIndex,
              options: {
                scaleFactor: renderScale,
                dpr,
                rotation,
                withAnnotations,
              },
            });
          } catch (error) {
            finish();
            logPrototype("render-error", {
              documentId,
              pageIndex,
              page: pageIndex + 1,
              label,
              activePageNumber,
              isActivePage,
              rotation,
              scale,
              renderScale,
              withAnnotations,
              error: renderErrorPayload(error),
            });
            return null;
          }

          task.wait(
            (blob) => {
              finish();
              renderCache.set(cacheKey, {
                blob,
                lastUsed: performance.now(),
              });
              pruneRenderCache();
              const durationMs = Math.round(performance.now() - renderStartedAt);
              if (canceled) {
                logPrototype("render-done-cached-after-effect-replaced", {
                  documentId,
                  pageIndex,
                  page: pageIndex + 1,
                  label,
                  activePageNumber,
                  isActivePage,
                  rotation,
                  scale,
                  renderScale,
                  dpr,
                  withAnnotations,
                  durationMs,
                  blobSize: blob.size,
                  blobType: blob.type,
                });
                return;
              }
              onDone(blob, durationMs, false);
              logPrototype("base-page-render-done", {
                documentId,
                pageIndex,
                page: pageIndex + 1,
                label,
                activePageNumber,
                isActivePage,
                rotation,
                scale,
                renderScale,
                dpr,
                withAnnotations,
                mode: withAnnotations ? "complete-composite" : "base-only",
                durationMs,
              });
              logPrototype(withAnnotations ? "annotation-render-done" : "base-page-render-done", {
                documentId,
                pageIndex,
                page: pageIndex + 1,
                label,
                activePageNumber,
                isActivePage,
                rotation,
                scale,
                renderScale,
                dpr,
                withAnnotations,
                durationMs,
              });
              if (withAnnotations) {
                logPrototype("complete-page-composite-ready", {
                  documentId,
                  pageIndex,
                  page: pageIndex + 1,
                  label,
                  activePageNumber,
                  scale,
                  renderScale,
                  durationMs,
                });
              }
              logPrototype("render-done", {
                documentId,
                pageIndex,
                page: pageIndex + 1,
                label,
                activePageNumber,
                isActivePage,
                rotation,
                scale,
                renderScale,
                dpr,
                withAnnotations,
                durationMs,
                blobSize: blob.size,
                blobType: blob.type,
              });
            },
            (error) => {
              finish();
              logPrototype(canceled ? "render-abort" : "render-error", {
                documentId,
                pageIndex,
                page: pageIndex + 1,
                label,
                activePageNumber,
                isActivePage,
                rotation,
                scale,
                renderScale,
                withAnnotations,
                error: renderErrorPayload(error),
              });
            },
          );

          return task;
        },
      });
    };

    if (shouldRenderPreview) {
      if (isActiveInteraction && urlRef.current) {
        if (isActivePage) {
          logPrototype("stale-complete-page-retained", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            reason: "keeping-existing-image-during-interaction",
            interactionAgeMs: Math.round(interactionAgeMs),
            scale,
          });
        }
      } else {
      const previewRenderDelayMs = Math.max(
        isActiveInteraction
          ? ACTIVE_INTERACTION_PREVIEW_DELAY_MS
          : isActivePage
            ? ACTIVE_PREVIEW_RENDER_DELAY_MS
            : INACTIVE_PREVIEW_RENDER_DELAY_MS,
        zoomHoldDelayMs,
      );
      previewRenderTimer = window.setTimeout(
        () => {
          previewTask = renderFromCacheOrStart({
            label: "preview",
            dpr: previewDpr,
            renderScale: previewScale,
            withAnnotations: true,
            onDone: (blob) => setBlobUrl(blob, "preview", true),
          });
        },
        previewRenderDelayMs,
      );
      }
    }

    if (shouldRenderFull) {
      const fullRenderDelayMs = Math.max(
        ACTIVE_HIGH_FIDELITY_RENDER_DELAY_MS,
        SETTLED_HIGH_FIDELITY_RENDER_DELAY_MS - interactionAgeMs,
        zoomHoldDelayMs,
      );
      fullRenderTimer = window.setTimeout(
        () => {
          logPrototype("render-full-scheduled", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            interactionAgeMs: Math.round(interactionAgeMs),
            delayMs: Math.round(fullRenderDelayMs),
            zoomHoldDelayMs: Math.round(zoomHoldDelayMs),
            scale,
          });
          fullTask = renderFromCacheOrStart({
            label: "full",
            dpr: fullDpr,
            renderScale: scale,
            withAnnotations: true,
            onDone: (blob) => setBlobUrl(blob, "full", true),
          });
        },
        fullRenderDelayMs,
      );
    }

    return () => {
      canceled = true;
      if (previewRenderTimer !== null) window.clearTimeout(previewRenderTimer);
      if (fullRenderTimer !== null) window.clearTimeout(fullRenderTimer);
      if (previewTask) {
        previewTask.abortQueued();
      }
      if (fullTask) {
        fullTask.abortQueued();
      }
    };
  }, [
    activePageNumber,
    documentId,
    isActivePage,
    lastInteractionAt,
    pageDistance,
    pageIndex,
    render.provides,
    rotation,
    scale,
    shouldRenderFull,
    shouldRenderPreview,
  ]);

  useEffect(() => {
    if (imageUrl) return;
    if (pageDistance > 1) return;
    const timer = window.setTimeout(() => {
      if (urlRef.current) return;
      pendingVisibleLoggedRef.current = true;
      logPrototype("complete-page-pending-visible", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        activePageNumber,
        pageDistance,
        reason: "waiting-for-first-complete-composite",
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activePageNumber, documentId, imageUrl, pageDistance, pageIndex]);

  useEffect(() => {
    if (!imageUrl || !imageStateRef.current?.withAnnotations) return;
    const timer = window.setTimeout(() => {
      if (urlRef.current && imageStateRef.current?.withAnnotations) return;
      logPrototype("annotation-disappeared", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        activePageNumber,
        reason: "complete-image-missing-after-paint",
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activePageNumber, documentId, imageUrl, pageIndex]);

  if (!imageUrl) {
    return (
      <div
        className="absolute inset-0 flex items-center justify-center border border-[var(--border-1)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-muted)]"
        data-render-quality="pending-complete"
        data-render-with-annotations="pending"
      >
        Rendering complete page
      </div>
    );
  }

  return (
    // Blob URLs from the PDF renderer cannot use Next's image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageUrl}
      alt=""
      className="absolute inset-0 h-full w-full select-none"
      decoding="async"
      draggable={false}
      data-render-quality={imageQuality ?? undefined}
      data-render-with-annotations={imageHasAnnotations ? "true" : "false"}
      data-render-paint-nonce={imagePaintNonce}
      onLoad={() => {
        const imageState = imageStateRef.current;
        const quality = imageState?.quality ?? null;
        const withAnnotations = Boolean(imageState?.withAnnotations);
        logPrototype("render-image-paint", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          activePageNumber,
          quality,
          scale,
          withAnnotations,
        });
        if (withAnnotations) {
          logPrototype("complete-page-composite-painted", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            quality,
            scale,
          });
        }
        if (!firstPaintLoggedRef.current) {
          firstPaintLoggedRef.current = true;
          logPrototype("first-visible-page-paint", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            quality,
            scale,
            withAnnotations,
          });
        }
        if (withAnnotations && !firstAnnotationPaintLoggedRef.current) {
          firstAnnotationPaintLoggedRef.current = true;
          logPrototype("first-annotation-visible-paint", {
            documentId,
            pageIndex,
            page: pageIndex + 1,
            activePageNumber,
            scale,
          });
        }
      }}
    />
  );
}

function PrototypeAnnotationLayer({
  activeTool,
  documentId,
  pageIndex,
}: {
  activeTool: PrototypeTool;
  documentId: string;
  pageIndex: number;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const lastLayerSignatureRef = useRef<string | null>(null);
  const strokeKey = `${documentId}:${pageIndex}`;
  const [strokes, setStrokes] = useState<PrototypeStroke[]>(
    () => prototypeStrokes.get(strokeKey) ?? [],
  );
  const activeStrokeRef = useRef<PrototypeStroke | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    let rafId = 0;
    const mountedAt = performance.now();
    logPrototype("editable-annotation-layer-mount-start", {
      documentId,
      pageIndex,
      page: pageIndex + 1,
    });
    requestAnimationFrame(() => {
      logPrototype("editable-annotation-layer-mount-done", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        durationMs: Math.round(performance.now() - mountedAt),
      });
      logPrototype("editable-annotation-ready", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
      });
      logPrototype("editable-layer-ready", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
      });
    });
    const logLayerState = (phase: string) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const paths = Array.from(layer.querySelectorAll("path"));
        const imageCount = layer.querySelectorAll("img").length;
        const svgCount = layer.querySelectorAll("svg").length;
        const filledPaths = paths.filter((path) => {
          const fill = path.getAttribute("fill");
          return fill && fill !== "none" && fill !== "transparent";
        });
        const signature = [
          imageCount,
          svgCount,
          paths.length,
          filledPaths.length,
        ].join(":");
        if (signature === lastLayerSignatureRef.current) return;
        lastLayerSignatureRef.current = signature;

        logPrototype("annotation-layer-dom", {
          documentId,
          pageIndex,
          page: pageIndex + 1,
          phase,
          images: imageCount,
          svgs: svgCount,
          paths: paths.length,
          filledPaths: filledPaths.length,
        });
      });
    };

    const pointFromEvent = (event: PointerEvent) => {
      const rect = layer.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      return {
        rect,
        localX,
        localY,
        point: {
          xPct: rect.width ? clampNumber(localX / rect.width, 0, 1) : 0,
          yPct: rect.height ? clampNumber(localY / rect.height, 0, 1) : 0,
        },
      };
    };

    const saveStrokes = (nextStrokes: PrototypeStroke[]) => {
      prototypeStrokes.set(strokeKey, nextStrokes);
      setStrokes(nextStrokes);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (activeTool !== "pen" && activeTool !== "highlight") return;
      const { rect, localX, localY, point } = pointFromEvent(event);
      const stroke: PrototypeStroke = {
        id: `${Date.now()}:${Math.random().toString(36).slice(2)}`,
        tool: activeTool,
        points: [point],
      };
      activeStrokeRef.current = stroke;
      saveStrokes([...(prototypeStrokes.get(strokeKey) ?? []), stroke]);
      layer.setPointerCapture?.(event.pointerId);
      logPrototype(activeTool === "pen" ? "pen-coordinate-check" : "highlighter-coordinate-check", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        clientX: Math.round(event.clientX),
        clientY: Math.round(event.clientY),
        localX: Math.round(localX),
        localY: Math.round(localY),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        xPct: rect.width ? Math.round((localX / rect.width) * 10000) / 100 : null,
        yPct: rect.height ? Math.round((localY / rect.height) * 10000) / 100 : null,
      });
      logPrototype("editable-stroke-start", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        tool: activeTool,
        strokeId: stroke.id,
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      const stroke = activeStrokeRef.current;
      if (!stroke) return;
      const { point } = pointFromEvent(event);
      const current = prototypeStrokes.get(strokeKey) ?? [];
      const next = current.map((item) =>
        item.id === stroke.id
          ? { ...item, points: [...item.points, point] }
          : item,
      );
      activeStrokeRef.current = next.find((item) => item.id === stroke.id) ?? null;
      saveStrokes(next);
    };

    const finishStroke = (event: PointerEvent) => {
      const stroke = activeStrokeRef.current;
      if (!stroke) return;
      activeStrokeRef.current = null;
      layer.releasePointerCapture?.(event.pointerId);
      logPrototype("editable-stroke-commit", {
        documentId,
        pageIndex,
        page: pageIndex + 1,
        tool: stroke.tool,
        strokeId: stroke.id,
        points: stroke.points.length,
      });
    };

    logLayerState("mount");
    const observer = new MutationObserver(() => logLayerState("mutation"));
    observer.observe(layer, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    layer.addEventListener("pointerdown", onPointerDown, { capture: true });
    layer.addEventListener("pointermove", onPointerMove, { capture: true });
    layer.addEventListener("pointerup", finishStroke, { capture: true });
    layer.addEventListener("pointercancel", finishStroke, { capture: true });

    return () => {
      layer.removeEventListener("pointerdown", onPointerDown, { capture: true });
      layer.removeEventListener("pointermove", onPointerMove, { capture: true });
      layer.removeEventListener("pointerup", finishStroke, { capture: true });
      layer.removeEventListener("pointercancel", finishStroke, { capture: true });
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeTool, documentId, pageIndex, strokeKey]);

  return (
    <div
      ref={layerRef}
      className="absolute inset-0 touch-none"
      data-testid={`embedpdf-edit-layer-${pageIndex + 1}`}
    >
      <AnnotationLayer
        documentId={documentId}
        pageIndex={pageIndex}
        style={{
          width: "100%",
          height: "100%",
        }}
        className="absolute inset-0"
      />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        {strokes.map((stroke) => (
          <polyline
            key={stroke.id}
            points={stroke.points.map((point) => `${point.xPct * 100},${point.yPct * 100}`).join(" ")}
            fill="none"
            stroke={stroke.tool === "highlight" ? "rgba(255, 214, 10, 0.55)" : "#d92d20"}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={stroke.tool === "highlight" ? 1.4 : 0.45}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    </div>
  );
}

function PrototypePage({
  activePageNumber,
  activeTool,
  documentId,
  lastInteractionAt,
  page,
}: {
  activePageNumber: number;
  activeTool: PrototypeTool;
  documentId: string;
  lastInteractionAt: number;
  page: RenderPageProps;
}) {
  const documentState = useDocumentState(documentId);
  const documentPage = documentState?.document?.pages?.[page.pageIndex];
  const pageRotation = documentPage?.rotation ?? 0;
  const documentRotation = documentState?.rotation ?? 0;
  const effectiveRotation = (pageRotation + documentRotation) % 4;
  const pageDistance = Math.abs(activePageNumber - page.pageNumber);
  const documentScale = documentState?.scale ?? 1;
  const canMountAnnotationLayer =
    activeTool !== "select" &&
    pageDistance <= 1 &&
    documentScale >= LOW_ZOOM_INTERACTIVE_LAYER_THRESHOLD;
  const annotationLayerKey = canMountAnnotationLayer
    ? [documentId, page.pageIndex, page.pageNumber, Math.round(documentScale * 1000), Math.round(lastInteractionAt)].join(":")
    : null;
  const [readyAnnotationLayerKey, setReadyAnnotationLayerKey] = useState<string | null>(null);
  const shouldMountAnnotationLayer = annotationLayerKey !== null && readyAnnotationLayerKey === annotationLayerKey;
  const geometrySignatureRef = useRef<string | null>(null);

  useEffect(() => {
    if (!annotationLayerKey) return;

    const interactionAgeMs = Math.max(0, performance.now() - lastInteractionAt);
    const delayMs = Math.max(250, INTERACTIVE_LAYER_IDLE_DELAY_MS - interactionAgeMs);
    const timer = window.setTimeout(() => {
      setReadyAnnotationLayerKey(annotationLayerKey);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [annotationLayerKey, lastInteractionAt]);

  useEffect(() => {
    const signature = [
      page.pageNumber,
      page.pageIndex,
      pageRotation,
      documentRotation,
      effectiveRotation,
      page.scale ?? null,
      documentState?.scale ?? null,
      page.width,
      page.height,
      page.rotatedWidth,
      page.rotatedHeight,
    ].join(":");
    if (geometrySignatureRef.current === signature) return;
    geometrySignatureRef.current = signature;

    logPrototype("page-geometry", {
      documentId,
      page: page.pageNumber,
      pageIndex: page.pageIndex,
      renderPropRotation: page.rotation ?? null,
      pageRotation,
      documentRotation,
      effectiveRotation,
      renderPropScale: page.scale ?? null,
      documentScale: documentState?.scale ?? null,
      width: page.width,
      height: page.height,
      rotatedWidth: page.rotatedWidth,
      rotatedHeight: page.rotatedHeight,
    });
  }, [
    documentId,
    documentRotation,
    documentState?.scale,
    effectiveRotation,
    page.height,
    page.pageIndex,
    page.pageNumber,
    page.rotatedHeight,
    page.rotatedWidth,
    page.rotation,
    page.scale,
    page.width,
    pageRotation,
  ]);

  return (
    <div
      className="relative overflow-hidden bg-white shadow-sm"
      data-embedpdf-page-index={page.pageIndex}
      data-embedpdf-page-number={page.pageNumber}
      style={{
        width: page.rotatedWidth,
        height: page.rotatedHeight,
        contain: "layout paint style",
        contentVisibility: "auto",
        containIntrinsicSize: `${page.rotatedWidth}px ${page.rotatedHeight}px`,
      }}
    >
      <PrototypeRenderLayer
        activePageNumber={activePageNumber}
        documentId={documentId}
        lastInteractionAt={lastInteractionAt}
        pageIndex={page.pageIndex}
        rotation={effectiveRotation}
      />
      {shouldMountAnnotationLayer ? (
        <PagePointerProvider
          documentId={documentId}
          pageIndex={page.pageIndex}
          style={{
            width: page.rotatedWidth,
            height: page.rotatedHeight,
          }}
          className="absolute inset-0"
        >
          <PrototypeAnnotationLayer
            activeTool={activeTool}
            documentId={documentId}
            pageIndex={page.pageIndex}
          />
        </PagePointerProvider>
      ) : null}
    </div>
  );
}

function DocumentStateLogger({
  documentId,
  documentName,
  documentState,
  isDocumentLoading,
  isError,
  isLoaded,
  onStatus,
}: {
  documentId: string;
  documentName: string;
  documentState: Record<string, unknown>;
  isDocumentLoading: boolean;
  isError: boolean;
  isLoaded: boolean;
  onStatus: (status: Partial<ViewerStatus>) => void;
}) {
  const status =
    typeof documentState.status === "string"
      ? documentState.status
      : isLoaded
        ? "loaded"
        : isError
          ? "error"
          : isDocumentLoading
            ? "loading"
            : "idle";
  const rawError =
    documentState.error ??
    documentState.errorCode ??
    documentState.errorDetails ??
    null;
  const documentError =
    rawError instanceof Error
      ? rawError.message
      : rawError
        ? String(rawError)
        : null;

  useEffect(() => {
    logPrototype("document-state", {
      documentId,
      documentName,
      status,
      isDocumentLoading,
      isError,
      isLoaded,
      error: documentError,
    });
    onStatus({ documentState: status, documentError });
  }, [
    documentId,
    documentName,
    documentError,
    isDocumentLoading,
    isError,
    isLoaded,
    onStatus,
    status,
  ]);

  return null;
}

export function EmbedPdfPrototype(props: EmbedPdfPrototypeProps) {
  const { backLink, documentDataBase64, documentId, documentName, documentUrl } = props;
  const viewportShellRef = useRef<HTMLDivElement | null>(null);
  const pdfiumWasmUrl =
    typeof window === "undefined"
      ? "/embedpdf/pdfium.wasm"
      : new URL("/embedpdf/pdfium.wasm", window.location.origin).toString();
  const { engine, isLoading, error } = usePrototypePdfiumEngine({
    wasmUrl: pdfiumWasmUrl,
    worker: true,
  });
  const [status, setStatus] = useState<ViewerStatus>({
    page: 1,
    totalPages: 0,
    zoom: 1,
    lastInteractionAt: 0,
    fps: 0,
    worstFrameMs: 0,
    sessionWorstFrameMs: 0,
    visiblePages: [],
    renderedPages: [],
    documentState: "loading",
    documentError: null,
  });
  const [activeTool, setActiveTool] = useState<PrototypeTool>("select");

  const updateStatus = useMemo(
    () => (patch: Partial<ViewerStatus>) => {
      setStatus((current) => ({
        ...current,
        ...patch,
        page: patch.page ?? current.page,
        totalPages: patch.totalPages ?? current.totalPages,
        zoom: patch.zoom ?? current.zoom,
        lastInteractionAt: patch.lastInteractionAt ?? current.lastInteractionAt,
        fps: patch.fps ?? current.fps,
        worstFrameMs: patch.worstFrameMs ?? current.worstFrameMs,
        sessionWorstFrameMs: patch.sessionWorstFrameMs ?? current.sessionWorstFrameMs,
        visiblePages: patch.visiblePages ?? current.visiblePages,
        renderedPages: patch.renderedPages ?? current.renderedPages,
        documentState: patch.documentState ?? current.documentState,
        documentError: patch.documentError ?? current.documentError,
      }));
    },
    [],
  );

  const plugins = useMemo<PluginBatchRegistrations>(
    () => [
      createPluginRegistration(DocumentManagerPluginPackage, {
        initialDocuments: [
          documentDataBase64
            ? {
                documentId,
                name: documentName,
                buffer: base64ToArrayBuffer(documentDataBase64),
                autoActivate: true,
              }
            : {
                documentId,
                name: documentName,
                url: documentUrl,
                autoActivate: true,
                mode: "range-request",
                requestOptions: { credentials: "include" },
              },
        ],
      }),
      createPluginRegistration(ViewportPluginPackage),
      createPluginRegistration(InteractionManagerPluginPackage),
      createPluginRegistration(ScrollPluginPackage, {
        defaultStrategy: ScrollStrategy.Vertical,
        defaultPageGap: 16,
        defaultBufferSize: SCROLLER_BUFFER_SIZE,
      }),
      createPluginRegistration(RenderPluginPackage),
      createPluginRegistration(ZoomPluginPackage, {
        defaultZoomLevel: ZoomMode.FitWidth,
        minZoom: 0.1,
        maxZoom: 5,
        zoomStep: 0.15,
      }),
      createPluginRegistration(RotatePluginPackage),
      createPluginRegistration(SelectionPluginPackage),
      createPluginRegistration(HistoryPluginPackage),
      createPluginRegistration(AnnotationPluginPackage, {
        annotationAuthor: "Walkthrough Prototype",
        autoCommit: false,
        deactivateToolAfterCreate: false,
        selectAfterCreate: false,
      }),
    ],
    [documentDataBase64, documentId, documentName, documentUrl],
  );

  if (isLoading || !engine) {
    return <div className="p-6 text-sm">Loading PDFium engine...</div>;
  }

  if (error) {
    return <div className="p-6 text-sm text-red-700">PDFium failed: {error.message}</div>;
  }

  return (
    <section className="viewer-editorial flex h-screen min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <EmbedPDF engine={engine} plugins={plugins}>
        <PrototypeTelemetry {...props} onStatus={updateStatus} />
        <div className="flex h-10 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="h-6 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[12px] leading-6 text-[var(--text-secondary)]">
              Home
            </div>
            <div className="max-w-[420px] truncate border-x border-[var(--border-2)] bg-[var(--bg-canvas)] px-3 text-[12px] leading-10 text-[var(--text-primary)]">
              {documentName}
            </div>
          </div>
          <div className="text-[12px] text-[var(--text-muted)]">
            {backLink}
          </div>
        </div>
        <div className="flex h-11 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4">
          <div className="text-[12px] font-medium text-[var(--text-secondary)]">
            EmbedPDF engine test
          </div>
          <div className="flex gap-2">
            <button className="h-8 rounded-[2px] border border-[var(--border-2)] px-3 text-[12px] text-[var(--text-secondary)]">
              Start Walkthrough
            </button>
            <button className="h-8 rounded-[2px] border border-[var(--accent)] bg-[var(--accent)] px-3 text-[12px] text-[#131315]">
              Share
            </button>
          </div>
        </div>
        <PrototypeControls documentId={documentId} onToolChange={setActiveTool} />
        <div className="grid min-h-0 flex-1 grid-cols-[248px_minmax(0,1fr)_260px]">
          <aside className="border-r border-[var(--border-1)] bg-[var(--bg-chrome)] p-3 text-[12px] text-[var(--text-muted)]">
            <div className="mb-3 text-[11px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
              Sheets
            </div>
            <div className="rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-2 text-[var(--text-primary)]">
              {props.floorName}
            </div>
          </aside>
          <div className="relative min-h-0 overflow-hidden">
          <DocumentContent documentId={documentId}>
            {({ documentState, isLoading: isDocumentLoading, isError, isLoaded }) => {
              if (isDocumentLoading) {
                return (
                  <>
                    <DocumentStateLogger
                      documentId={documentId}
                      documentName={documentName}
                      documentState={documentState as unknown as Record<string, unknown>}
                      isDocumentLoading={isDocumentLoading}
                      isError={isError}
                      isLoaded={isLoaded}
                      onStatus={updateStatus}
                    />
                    <div className="p-6 text-sm">Loading {documentName}...</div>
                  </>
                );
              }

              if (isError) {
                return (
                  <>
                    <DocumentStateLogger
                      documentId={documentId}
                      documentName={documentName}
                      documentState={documentState as unknown as Record<string, unknown>}
                      isDocumentLoading={isDocumentLoading}
                      isError={isError}
                      isLoaded={isLoaded}
                      onStatus={updateStatus}
                    />
                    <div className="p-6 text-sm text-red-700">
                      Could not load this PDF in EmbedPDF.
                    </div>
                  </>
                );
              }

              if (!isLoaded || !documentState.document) {
                return (
                  <DocumentStateLogger
                    documentId={documentId}
                    documentName={documentName}
                    documentState={documentState as unknown as Record<string, unknown>}
                    isDocumentLoading={isDocumentLoading}
                    isError={isError}
                    isLoaded={isLoaded}
                    onStatus={updateStatus}
                  />
                );
              }

              return (
                <>
                  <DocumentStateLogger
                    documentId={documentId}
                    documentName={documentName}
                    documentState={documentState as unknown as Record<string, unknown>}
                    isDocumentLoading={isDocumentLoading}
                    isError={isError}
                    isLoaded={isLoaded}
                    onStatus={updateStatus}
                  />
                  <PrototypeViewportInput
                    documentId={documentId}
                    viewportRef={viewportShellRef}
                  />
                  <div ref={viewportShellRef} className="h-full min-h-0">
                    <Viewport
                      documentId={documentId}
                      data-testid="embedpdf-scrollport"
                      className="h-full min-h-0 overflow-auto bg-[var(--bg-canvas-deep)]"
                    >
                      <PrototypeSmoothZoomGesture documentId={documentId}>
                        <Scroller
                          documentId={documentId}
                          className="relative"
                          renderPage={(page) => (
                            <PrototypePage
                              key={`${documentId}:${page.pageIndex}`}
                              activePageNumber={status.page}
                              activeTool={activeTool}
                              documentId={documentId}
                              lastInteractionAt={status.lastInteractionAt}
                              page={page as RenderPageProps}
                            />
                          )}
                        />
                      </PrototypeSmoothZoomGesture>
                    </Viewport>
                  </div>
                </>
              );
            }}
          </DocumentContent>
          </div>

          <aside className="border-l border-[var(--border-1)] bg-[var(--bg-chrome)] p-3 text-xs text-[var(--text-secondary)]">
            <div className="font-semibold text-[var(--text-primary)]">Live logs</div>
            <dl className="mt-3 space-y-2">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-muted)]">Document</dt>
                <dd className="truncate text-right">{documentName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">Page</dt>
                <dd>
                  {status.page} / {status.totalPages || "-"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">Zoom</dt>
                <dd>{Math.round(status.zoom * 100)}%</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">FPS</dt>
                <dd>{status.fps || "-"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">Worst frame now</dt>
                <dd>{status.worstFrameMs || "-"} ms</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">Worst frame session</dt>
                <dd>{status.sessionWorstFrameMs || "-"} ms</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-muted)]">PDF state</dt>
                <dd className="truncate text-right">{status.documentState}</dd>
              </div>
              {status.documentError ? (
                <div>
                  <dt className="text-[var(--text-muted)]">PDF error</dt>
                  <dd className="mt-1 break-words text-red-700">
                    {status.documentError}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-[var(--text-muted)]">Visible pages</dt>
                <dd className="mt-1 break-words">
                  {status.visiblePages?.length ? status.visiblePages.join(", ") : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Rendered pages</dt>
                <dd className="mt-1 break-words">
                  {status.renderedPages?.length ? status.renderedPages.join(", ") : "-"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-[var(--text-muted)]">
              Console logs use the <code>[embedpdf:*]</code> prefix.
            </p>
          </aside>
        </div>
      </EmbedPDF>
    </section>
  );
}
