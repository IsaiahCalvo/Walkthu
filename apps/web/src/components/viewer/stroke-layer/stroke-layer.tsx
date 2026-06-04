"use client";

// VIEW-08 / DRAW-01..03 — Floor-plan canvas pen + highlighter.
//
// StrokeLayer mounts portal-style into each [data-page-key] wrapper, mirroring
// the PinLayer pattern (apps/web/src/components/viewer/pin-layer/pin-layer.tsx
// `PortalToPageWrapper`). Each page gets its own SVG that fills 100% × 100%.
//
// Pointer-events:
//   - active tool === "pen" | "highlighter": SVG layer captures pointerdown /
//     pointermove / pointerup → builds a stroke and persists on pointerup.
//   - active tool === "eraser": SVG layer accepts clicks on existing <path>
//     elements; click soft-deletes via deleteAnnotationAction.
//   - any other tool: pointer-events:none so PinLayer / smart-delete still work.
//
// Stroke style mirrors tiptap-drawing-canvas-tools.ts so the look matches
// across the two drawing surfaces (tiptap canvas inside notes vs floor-plan
// canvas here): pen = solid #000 100% 2px, highlighter = #fde047 40% 12px.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import type {
  AnnotationRecord as ServerAnnotationRecord,
  FloorRecord,
} from "@/lib/walkthroughs";
import { useIsReadonly } from "../viewer-mode";
import type { ToolId } from "../viewer-toolbar";
import { pointsToSvgPath, type StrokePoint } from "./stroke-path";
import {
  HIGHLIGHTER_DEFAULT,
  PEN_DEFAULT,
  POINT_LOG_EVERY_N,
  annotationHydrationSummary,
  enumerateStrokeLayerPages,
  isDrawingTool,
  isStrokeLayerTool,
  type LiveStroke,
} from "./stroke-layer-model";
import { useLiveStrokeState } from "./use-live-stroke-state";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

// Re-export the server-side row shape so consumers don't have to know two types.
export type AnnotationRecord = ServerAnnotationRecord;

export type StrokeLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  pageCount: Record<string, number>;
  activeTool: ToolId;
  /** Server-rendered annotations grouped by `${floorId}:${pageIndex}`. */
  annotationsByPage: Record<string, AnnotationRecord[]>;
};

function strokePointsDataAttribute(points: ReadonlyArray<{ xPct: number; yPct: number }>) {
  return points
    .filter((point) => Number.isFinite(point.xPct) && Number.isFinite(point.yPct))
    .map((point) => `${point.xPct},${point.yPct}`)
    .join(" ");
}

export function StrokeLayer({
  walkthroughId,
  floors,
  pageCount,
  activeTool,
  annotationsByPage,
}: StrokeLayerProps) {
  const isReadonly = useIsReadonly();

  // [draw:canvas:hydrate] — log once on first render with the total stroke
  // count so the Ctrl+Shift+L dump shows what came from the server.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const summary = annotationHydrationSummary(annotationsByPage);
    console.log("[draw:canvas:hydrate]", {
      walkthroughId,
      totalStrokes: summary.totalStrokes,
      pages: summary.pages,
    });
  }, [annotationsByPage, walkthroughId]);

  // [draw:canvas:tool-active] — fires only when the user switches INTO a
  // drawing tool (pen / highlighter / eraser).
  useEffect(() => {
    if (isStrokeLayerTool(activeTool)) {
      console.log("[draw:canvas:tool-active]", { tool: activeTool });
    }
  }, [activeTool]);

  const {
    effectiveByPage,
    selectedAnnotationIds,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    selectAnnotation,
    clearSelection,
    loadPageAnnotations,
  } = useStrokeAnnotationState(annotationsByPage, {
    walkthroughId,
    lazyLoad: !isReadonly,
  });

  const { handleStrokeFinalized, handleEraseAnnotation } =
    useStrokeAnnotationActions({
      walkthroughId,
      addOptimisticAnnotation,
      replaceOptimisticAnnotation,
      removeOptimisticAnnotation,
      markAnnotationDeleted,
      restoreAnnotationDeleted,
    });

  const {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
  } = useLiveStrokeState(handleStrokeFinalized);

  const pages = useMemo(
    () => enumerateStrokeLayerPages(floors, pageCount),
    [floors, pageCount],
  );

  return (
    <>
      {pages.map(({ floorId, pageIndex, pageKey }) => (
        <PortalToPageWrapper
          key={pageKey}
          floorId={floorId}
          pageIndex={pageIndex}
        >
          <PageStrokeOverlay
            floorId={floorId}
            pageIndex={pageIndex}
            pageKey={pageKey}
            activeTool={activeTool}
            annotations={effectiveByPage[pageKey] ?? []}
            selectedAnnotationIds={selectedAnnotationIds}
            liveStroke={
              liveStroke && liveStroke.pageKey === pageKey ? liveStroke : null
            }
            onStrokeStart={handleStrokeStart}
            onStrokePoint={handleStrokePoint}
            onStrokeEnd={handleStrokeEnd}
            onEraseAnnotation={handleEraseAnnotation}
            onSelectAnnotation={selectAnnotation}
            onClearSelection={clearSelection}
            onPageRendered={loadPageAnnotations}
          />
        </PortalToPageWrapper>
      ))}
    </>
  );
}

type PageStrokeOverlayProps = {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: LiveStroke | null;
  onStrokeStart: (stroke: LiveStroke) => void;
  onStrokePoint: (point: StrokePoint, pointerId: number) => void;
  onStrokeEnd: (pointerId: number) => void;
  onEraseAnnotation: (annotationId: string) => void;
  onSelectAnnotation: (annotationId: string) => void;
  onClearSelection: () => void;
  onPageRendered: (page: {
    floorId: string;
    pageIndex: number;
    pageKey: string;
  }) => void;
};

function PageStrokeOverlay({
  floorId,
  pageIndex,
  pageKey,
  activeTool,
  annotations,
  selectedAnnotationIds,
  liveStroke,
  onStrokeStart,
  onStrokePoint,
  onStrokeEnd,
  onEraseAnnotation,
  onSelectAnnotation,
  onClearSelection,
  onPageRendered,
}: PageStrokeOverlayProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Counter for rate-limited [draw:canvas:stroke-point] logging.
  const pointCounterRef = useRef(0);
  // Cached page-rect dimensions for the live-stroke path render. We measure
  // on pointerdown and reuse during the move stream so we don't trigger a
  // layout per move event.
  const [pageRect, setPageRect] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  const [isNearViewport, setIsNearViewport] = useState(false);

  const isDrawingToolActive = isDrawingTool(activeTool);
  const isEraserTool = activeTool === "eraser";
  const isSelectTool = activeTool === "select";
  const interactive = isDrawingToolActive || isEraserTool || isSelectTool;
  const shouldPaintAnnotations = isNearViewport || liveStroke !== null;

  useEffect(() => {
    if (!isNearViewport) return;
    onPageRendered({ floorId, pageIndex, pageKey });
  }, [floorId, isNearViewport, onPageRendered, pageIndex, pageKey]);

  // Re-measure when the wrapper's bbox changes — picks up zoom-driven
  // re-layouts. ResizeObserver follows the SVG's parent (the data-page-key
  // wrapper) so we don't measure ourselves and infinite-loop.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const parent = svg.parentElement;
    if (!parent) return;
    const measure = () => {
      const rect = parent.getBoundingClientRect();
      setPageRect((prev) =>
        prev.w === rect.width && prev.h === rect.height
          ? prev
          : { w: rect.width, h: rect.height },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const page = svg.parentElement;
    if (!page) return;
    if (typeof IntersectionObserver === "undefined") {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setIsNearViewport(true);
      });
      return () => {
        cancelled = true;
      };
    }
    const root = page.closest('[data-testid="viewer-viewport"]') as
      | HTMLElement
      | null;
    const observer = new IntersectionObserver(
      ([entry]) => setIsNearViewport(Boolean(entry?.isIntersecting)),
      { root, rootMargin: "900px 0px", threshold: 0 },
    );
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  const eventToPercent = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>): StrokePoint | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const xPct = (e.clientX - rect.left) / rect.width;
      const yPct = (e.clientY - rect.top) / rect.height;
      return {
        xPct: Math.max(0, Math.min(1, xPct)),
        yPct: Math.max(0, Math.min(1, yPct)),
      };
    },
    [],
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!isDrawingToolActive) return;
      // Don't start a stroke when clicking on an existing path (eraser path
      // is handled by per-path onClick; for drawing tools we want fresh
      // strokes regardless).
      const point = eventToPercent(e);
      if (!point) return;
      e.preventDefault();
      // Capture the pointer so move/up keep firing even if the cursor leaves
      // the SVG bounds mid-stroke.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* setPointerCapture can throw on some browsers; ignore. */
      }
      pointCounterRef.current = 0;
      console.log("[draw:canvas:stroke-start]", {
        kind: activeTool,
        pageKey,
        startXPct: point.xPct,
        startYPct: point.yPct,
      });
      onStrokeStart({
        pageKey,
        floorId,
        pageIndex,
        kind: activeTool === "pen" ? "pen" : "highlighter",
        points: [point],
        pointerId: e.pointerId,
      });
    },
    [
      activeTool,
      eventToPercent,
      floorId,
      isDrawingToolActive,
      onStrokeStart,
      pageIndex,
      pageKey,
    ],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      const point = eventToPercent(e);
      if (!point) return;
      pointCounterRef.current += 1;
      if (pointCounterRef.current % POINT_LOG_EVERY_N === 0) {
        console.log("[draw:canvas:stroke-point]", {
          n: pointCounterRef.current,
          xPct: point.xPct,
          yPct: point.yPct,
          pageKey,
        });
      }
      onStrokePoint(point, e.pointerId);
    },
    [eventToPercent, liveStroke, onStrokePoint, pageKey],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      onStrokeEnd(e.pointerId);
    },
    [liveStroke, onStrokeEnd],
  );

  // Live-stroke style — pulled per-tool so the in-progress path looks like
  // the committed style.
  const liveStyle =
    liveStroke?.kind === "highlighter"
      ? HIGHLIGHTER_DEFAULT
      : PEN_DEFAULT;

  return (
    <svg
      ref={svgRef}
      data-stroke-layer-page={pageKey}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        // Drawing tools own pointer events on this layer; eraser too (so the
        // SVG receives the click on a path). Otherwise pass through to
        // PinLayer / smart-delete.
        pointerEvents: interactive && isNearViewport ? "auto" : "none",
        // Pen/highlighter: crosshair cursor matches place-node UX.
        cursor: isDrawingToolActive
          ? "crosshair"
          : isEraserTool
            ? "pointer"
            : "default",
        // Sit above the page bitmap, below the pin overlay (which uses
        // higher z-index via PinLayer's tailwind classes).
        zIndex: 5,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={
        isSelectTool
          ? (e) => {
              if (e.target === e.currentTarget) onClearSelection();
            }
          : undefined
      }
      // touch-action: none so the browser doesn't treat the pen-drag as
      // a scroll/pan gesture on touch devices.
      // (CSS touch-action; the inline style key uses kebab via a stringly
      // assignment below to avoid TS typing on the React style object.)
    >
      {/* Existing strokes — each <path> is its own click target so the
          eraser tool can soft-delete on click. */}
      {shouldPaintAnnotations ? annotations.map((a) => (
        <path
          key={a.id}
          data-annotation-id={a.id}
          data-annotation-points={strokePointsDataAttribute(a.stroke.points)}
          data-annotation-stroke-width={a.stroke.widthPx}
          d={pointsToSvgPath(a.stroke.points, pageRect.w, pageRect.h)}
          stroke={a.stroke.color}
          strokeOpacity={a.stroke.opacity}
          strokeWidth={
            selectedAnnotationIds.has(a.id) ? a.stroke.widthPx + 4 : a.stroke.widthPx
          }
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          strokeDasharray={selectedAnnotationIds.has(a.id) ? "6 4" : undefined}
          // Non-scaling stroke keeps the visual width steady regardless of
          // the outer zoom transform — matches how the user expects ink to
          // look at any zoom level.
          vectorEffect="non-scaling-stroke"
          style={{
            // Each path needs its own pointer-events to be a click target
            // (the SVG container's pointer-events:auto isn't inherited by
            // children when the children are SVG paths drawing fill:none).
            pointerEvents: isEraserTool || isSelectTool ? "auto" : "none",
            cursor: isEraserTool || isSelectTool ? "pointer" : "default",
          }}
          onClick={
            isEraserTool || isSelectTool
              ? (e) => {
                  e.stopPropagation();
                  if (isSelectTool) {
                    onSelectAnnotation(a.id);
                    return;
                  }
                  // Synthetic optimistic-id paths can't be erased before
                  // they've persisted; safer to ignore until the temp id
                  // gets swapped for a real one.
                  if (a.id.startsWith("optimistic-")) return;
                  onEraseAnnotation(a.id);
                }
              : undefined
          }
        />
      )) : null}

      {/* In-progress live stroke — rendered while the user holds pointer down. */}
      {liveStroke && pageRect.w > 0 ? (
        <path
          data-live-stroke=""
          d={pointsToSvgPath(liveStroke.points, pageRect.w, pageRect.h)}
          stroke={liveStyle.color}
          strokeOpacity={liveStyle.opacity}
          strokeWidth={liveStyle.widthPx}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
    </svg>
  );
}

// Same portal pattern as PinLayer's PortalToPageWrapper. MutationObserver keeps
// the target fresh without polling every animation frame for every PDF page.
function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    const selector = `[data-page-key="${CSS.escape(key)}"]`;
    let cancelled = false;
    let current: HTMLElement | null = null;

    function syncTarget() {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(selector);
      if (el !== current) {
        current = el;
        setTarget(el);
      }
    }

    syncTarget();
    const observer = new MutationObserver(syncTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelled = true;
      observer.disconnect();
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}
