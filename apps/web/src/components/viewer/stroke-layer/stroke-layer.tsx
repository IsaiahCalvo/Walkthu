"use client";

// StrokeLayer mounts portal-style into each [data-page-key] wrapper, mirroring
// the PinLayer pattern (apps/web/src/components/viewer/pin-layer/pin-layer.tsx
// `PortalToPageWrapper`). Each page gets its own SVG that fills 100% × 100%.
//
// Pointer-events:
//   - active tool === "pen" | "highlighter": SVG layer captures pointerdown /
//     pointermove / pointerup → builds a stroke and persists on pointerup.
//   - active tool === "eraser": both modes capture a swept gesture;
//     only freehand ink is carved, while other marks erase atomically.
//   - select: narrow HTML hit regions stay interactive; the SVG passes through.
//   - other tools: pointer-events:none so PinLayer / smart-delete still work.
//
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationMutationRow } from "@/lib/annotation-mutation";
import type {
  AnnotationRecord as ServerAnnotationRecord,
  FloorRecord,
} from "@/lib/walkthroughs";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { useViewerActiveState } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";
import {
  annotationHistoryDirection,
  shouldIgnoreViewerHotkeyTarget,
} from "../viewer-hotkeys";
import {
  selectionBBox,
  transformStroke,
} from "../selection/stroke-selection-model";
import { visibleResizeCorners } from "../selection/selection-handle-visibility";
import {
  clientPointInSvg,
  resizeCornerPoints,
  screenToLocalScale,
  strokeHitRegions,
  transformForSession,
  type ResizeCorner,
  type TransformSession,
} from "../selection/stroke-transform-interaction";
import {
  canonicalGeometry,
  eraseStrokeGeometry,
  outlineGeometryToSvgPath,
  strokeGeometryPoints,
  type StrokeGeometry,
} from "./geometry-eraser";
import {
  pointsToSvgPath,
  segmentsToSvgPath,
  type StrokePoint,
} from "./stroke-path";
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
import { useAnnotationHistoryActions } from "./use-annotation-history-actions";
import {
  historyCommandForCreate,
  historyCommandForSavedMutation,
} from "./annotation-history-mutation";
import {
  onAnnotationHistoryRequest,
  publishAnnotationHistoryState,
} from "./undo-command-bus";
import { useUndoStack } from "./use-undo-stack";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import {
  useStrokeAnnotationActions,
  type SavedStrokeMutation,
} from "./use-stroke-annotation-actions";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";
import { useStrokeStyles } from "./stroke-style-store";
import {
  isShapeTool,
  shapeDraftStroke,
  shapeDragDistancePx,
} from "./shape-geometry";
import {
  strokeInkPaddingPx,
  strokeIntersectsEraserBounds,
  strokePointBounds,
  strokeTouchesEraser,
  type StrokePointBounds,
} from "./use-eraser-drag";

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

function strokePointsDataAttribute(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
) {
  return points
    .filter(
      (point) => Number.isFinite(point.xPct) && Number.isFinite(point.yPct),
    )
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
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const strokeStyles = useStrokeStyles();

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
    setAnnotationPatch,
    selectAnnotation,
    clearSelection,
    loadPageAnnotations,
  } = useStrokeAnnotationState(annotationsByPage, {
    walkthroughId,
    lazyLoad: !isReadonly,
  });

  const mutationGate = useAnnotationMutationGate();
  const discardMutationRetryRef = useRef<() => void>(() => {});
  const discardMutationRetryBeforeReplay = useCallback(
    () => discardMutationRetryRef.current(),
    [],
  );
  const [historyError, setHistoryError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const reportHistoryFailure = useCallback((reason: string) => {
    const stale = /changed|refresh/i.test(reason);
    setHistoryError({
      message: stale
        ? "That annotation changed elsewhere. Reload before retrying undo or redo."
        : "Couldn’t apply undo or redo. The confirmed state was restored; try again.",
      retryable: false,
    });
  }, []);
  const clearHistoryError = useCallback(() => setHistoryError(null), []);
  const applyHistory = useAnnotationHistoryActions({
    walkthroughId,
    setAnnotationPatch,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    onFailure: reportHistoryFailure,
    onSuccess: clearHistoryError,
  });
  const history = useUndoStack({
    walkthroughId,
    ownsActiveViewer,
    apply: applyHistory,
    mutationGate,
    beforeReplay: discardMutationRetryBeforeReplay,
  });
  const {
    commit: commitHistory,
    undo: undoHistory,
    redo: redoHistory,
    canUndo,
    canRedo,
    busy: historyBusy,
  } = history;
  const recordCreateHistory = useCallback(
    (annotation: AnnotationRecord) => {
      const command = historyCommandForCreate(annotation);
      if (command) commitHistory(command);
    },
    [commitHistory],
  );
  const recordSavedMutationHistory = useCallback(
    (changes: SavedStrokeMutation[], rows: AnnotationMutationRow[]) => {
      const command = historyCommandForSavedMutation({
        walkthroughId,
        changes,
        rows,
      });
      if (command) commitHistory(command);
    },
    [commitHistory, walkthroughId],
  );

  const {
    handleStrokeFinalized,
    handleEraseAnnotation,
    handleStrokeUpdated,
    handlePartialErase,
    mutationError,
    retryMutation,
    reportPartialEraseRejected,
    dismissMutationError,
    discardMutationRetry,
    mutationBusy,
  } = useStrokeAnnotationActions({
    walkthroughId,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    strokeStyles,
    mutationGate,
    onCreateConfirmed: recordCreateHistory,
    onSavedMutationConfirmed: recordSavedMutationHistory,
  });

  useEffect(() => {
    discardMutationRetryRef.current = discardMutationRetry;
    return () => {
      discardMutationRetryRef.current = () => {};
    };
  }, [discardMutationRetry]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    publishAnnotationHistoryState(walkthroughId, {
      canUndo,
      canRedo,
      busy: historyBusy || mutationBusy,
    });
    const removeRequest = onAnnotationHistoryRequest(
      walkthroughId,
      (direction) => {
        if (direction === "undo") void undoHistory();
        else void redoHistory();
      },
    );
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      const direction = annotationHistoryDirection(event);
      if (!direction) return;
      event.preventDefault();
      if (direction === "undo") void undoHistory();
      else void redoHistory();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      removeRequest();
      window.removeEventListener("keydown", handleKeyDown);
      publishAnnotationHistoryState(walkthroughId, {
        canUndo: false,
        canRedo: false,
        busy: false,
      });
    };
  }, [
    canRedo,
    canUndo,
    historyBusy,
    mutationBusy,
    ownsActiveViewer,
    redoHistory,
    undoHistory,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener(
      "walkthrough.stroke.style.requested",
      ({ detail }) => {
        const { walkthroughId: eventWalkthroughId, patch } = detail;
        if (
          eventWalkthroughId !== walkthroughId ||
          selectedAnnotationIds.size !== 1
        )
          return;
        const annotationId = selectedAnnotationIds.values().next().value as
          string | undefined;
        if (!annotationId) return;
        const annotation = Object.values(effectiveByPage)
          .flat()
          .find((candidate) => candidate.id === annotationId);
        if (!annotation) return;
        const color =
          typeof patch.color === "string" &&
          /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(
            patch.color,
          )
            ? patch.color
            : annotation.stroke.color;
        const widthPx =
          Number.isFinite(patch.widthPx) &&
          Number(patch.widthPx) > 0 &&
          Number(patch.widthPx) <= 200
            ? Number(patch.widthPx)
            : annotation.stroke.widthPx;
        void handleStrokeUpdated(annotation, {
          ...annotation.stroke,
          color,
          widthPx,
        });
      },
    );
  }, [
    effectiveByPage,
    handleStrokeUpdated,
    ownsActiveViewer,
    selectedAnnotationIds,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    const annotationId =
      selectedAnnotationIds.size === 1
        ? (selectedAnnotationIds.values().next().value as string | undefined)
        : undefined;
    const annotation = annotationId
      ? Object.values(effectiveByPage)
          .flat()
          .find((candidate) => candidate.id === annotationId)
      : undefined;
    dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
      walkthroughId,
      selection:
        annotation &&
        (annotation.kind === "pen" || annotation.kind === "highlighter")
          ? {
              kind: annotation.kind,
              color: annotation.stroke.color,
              widthPx: annotation.stroke.widthPx,
            }
          : null,
    });
  }, [effectiveByPage, ownsActiveViewer, selectedAnnotationIds, walkthroughId]);

  const {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  } = useLiveStrokeState(handleStrokeFinalized);

  const pages = useMemo(
    () => enumerateStrokeLayerPages(floors, pageCount),
    [floors, pageCount],
  );

  const visibleMutationError = mutationError ?? historyError;

  return (
    <>
      {visibleMutationError ? (
        <div
          role="status"
          className="fixed left-1/2 top-4 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] px-3 py-2 text-xs text-[var(--text-secondary)] shadow-lg"
        >
          <span>{visibleMutationError.message}</span>
          {visibleMutationError.retryable ? (
            <button
              type="button"
              onClick={() => void retryMutation()}
              className="text-[var(--accent)]"
            >
              Retry
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss stroke message"
            onClick={() => {
              dismissMutationError();
              setHistoryError(null);
            }}
          >
            ×
          </button>
        </div>
      ) : null}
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
            canMutate={ownsActiveViewer && !mutationBusy && !historyBusy}
            eraserMode={strokeStyles.eraser.mode}
            eraserRadiusPx={strokeStyles.eraser.radiusPx}
            penStyle={strokeStyles.pen}
            highlighterStyle={strokeStyles.highlighter}
            textStyle={strokeStyles.text}
            annotations={effectiveByPage[pageKey] ?? []}
            selectedAnnotationIds={selectedAnnotationIds}
            liveStroke={
              liveStroke && liveStroke.pageKey === pageKey ? liveStroke : null
            }
            onStrokeStart={handleStrokeStart}
            onStrokePoint={handleStrokePoint}
            onStrokeEnd={handleStrokeEnd}
            onStrokeCancel={handleStrokeCancel}
            onTextCreate={(stroke) => void handleStrokeFinalized(stroke)}
            onEraseAnnotation={handleEraseAnnotation}
            onUpdateAnnotation={handleStrokeUpdated}
            onPartialErase={handlePartialErase}
            onPartialEraseRejected={reportPartialEraseRejected}
            onSelectAnnotation={selectAnnotation}
            onClearSelection={clearSelection}
            onPageRendered={loadPageAnnotations}
          />
        </PortalToPageWrapper>
      ))}
    </>
  );
}

export type PageStrokeOverlayProps = {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  activeTool: ToolId;
  canMutate: boolean;
  eraserMode: "partial" | "entire";
  eraserRadiusPx: number;
  penStyle: {
    color: string;
    widthPx: number;
    lineStyle?: "solid" | "dashed" | "dotted";
  };
  highlighterStyle: { color: string; widthPx: number };
  textStyle: { color: string; widthPx: number; opacity: number };
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: LiveStroke | null;
  onStrokeStart: (stroke: LiveStroke) => void;
  onStrokePoint: (point: StrokePoint, pointerId: number) => void;
  onStrokeEnd: (
    pointerId: number,
    finalize?: (stroke: LiveStroke) => LiveStroke | null,
  ) => void;
  onStrokeCancel: (pointerId: number) => void;
  onTextCreate: (stroke: LiveStroke) => void;
  onEraseAnnotation: (annotation: ServerAnnotationRecord) => void;
  onUpdateAnnotation: (
    annotation: ServerAnnotationRecord,
    stroke: AnnotationStroke,
  ) => void;
  onPartialErase: (changes: SavedStrokeMutation[]) => void;
  onPartialEraseRejected: () => void;
  onSelectAnnotation: (annotationId: string) => void;
  onClearSelection: () => void;
  onPageRendered: (page: {
    floorId: string;
    pageIndex: number;
    pageKey: string;
  }) => void;
};

export function PageStrokeOverlay({
  floorId,
  pageIndex,
  pageKey,
  activeTool,
  canMutate,
  eraserMode,
  eraserRadiusPx,
  penStyle,
  highlighterStyle,
  textStyle,
  annotations,
  selectedAnnotationIds,
  liveStroke,
  onStrokeStart,
  onStrokePoint,
  onStrokeEnd,
  onStrokeCancel,
  onTextCreate,
  onUpdateAnnotation,
  onPartialErase,
  onPartialEraseRejected,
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
  const [visualScreenToLocalScale, setVisualScreenToLocalScale] = useState(1);
  const [erasePreview, setErasePreview] = useState<
    ReadonlyMap<string, StrokeGeometry | "deleted">
  >(new Map());
  const erasePreviewRef = useRef<
    ReadonlyMap<string, StrokeGeometry | "deleted">
  >(new Map());
  const eraseBudgetRejectedRef = useRef(false);
  const eraseDragRef = useRef<{
    pointerId: number;
    point: StrokePoint;
    mode: "partial" | "entire";
    radiusPx: number;
    screenToPageScale: number;
    width: number;
    height: number;
    annotations: AnnotationRecord[];
    captureTarget: SVGSVGElement;
  } | null>(null);
  const finishEraserRef = useRef<() => void>(() => {});
  const [transformSession, setTransformSession] =
    useState<TransformSession | null>(null);
  const [transformPreview, setTransformPreview] = useState<{
    annotationId: string;
    stroke: AnnotationStroke;
  } | null>(null);
  const [shapeConstrain, setShapeConstrain] = useState(false);
  const [textDraft, setTextDraft] = useState<{
    kind: "text" | "callout";
    xPct: number;
    yPct: number;
    value: string;
  } | null>(null);

  const isDrawingToolActive = isDrawingTool(activeTool);
  const isShapeToolActive = isShapeTool(activeTool);
  const isTextToolActive = activeTool === "text" || activeTool === "callout";
  const isEraserTool = activeTool === "eraser";
  const isSelectTool = activeTool === "select";
  const interactive =
    canMutate &&
    (isDrawingToolActive || isShapeToolActive || isTextToolActive || isEraserTool);
  const rootPointerEvents =
    canMutate && isNearViewport && interactive ? "auto" : "none";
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
      if (eraseDragRef.current) finishEraserRef.current();
      const rect = parent.getBoundingClientRect();
      const width = svg.clientWidth || parent.clientWidth || rect.width;
      const height = svg.clientHeight || parent.clientHeight || rect.height;
      setPageRect((prev) =>
        prev.w === width && prev.h === height ? prev : { w: width, h: height },
      );
      const nextScale = screenToLocalScale(svg);
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if ((!isSelectTool || selectedAnnotationIds.size === 0) && !isEraserTool) return;
    if (typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    const sample = () => {
      const nextScale = screenToLocalScale(svgRef.current);
      const drag = eraseDragRef.current;
      if (drag && Math.abs(nextScale - drag.screenToPageScale) > 0.001) finishEraserRef.current();
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [isEraserTool, isSelectTool, selectedAnnotationIds.size]);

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
    const root = page.closest(
      '[data-testid="viewer-viewport"]',
    ) as HTMLElement | null;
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
      const local = clientPointInSvg(svg, e.clientX, e.clientY);
      const width = svg.clientWidth || pageRect.w;
      const height = svg.clientHeight || pageRect.h;
      if (!local || width <= 0 || height <= 0) return null;
      const xPct = local.x / width;
      const yPct = local.y / height;
      return {
        xPct: Math.max(0, Math.min(1, xPct)),
        yPct: Math.max(0, Math.min(1, yPct)),
      };
    },
    [pageRect.h, pageRect.w],
  );

  const textInkBounds = useCallback((annotation: AnnotationRecord, width: number, height: number): StrokePointBounds[] => {
    const svg = svgRef.current;
    const element = svg?.querySelector(`[data-annotation-id="${CSS.escape(annotation.id)}"] foreignObject div`);
    if (!svg || !element || !annotation.stroke.text) return [];
    const range = document.createRange();
    range.selectNodeContents(element);
    if (typeof range.getClientRects === "function") {
      const clip = element.getBoundingClientRect();
      return Array.from(range.getClientRects()).flatMap(rect => {
        const left = Math.max(rect.left, clip.left), right = Math.min(rect.right, clip.right), top = Math.max(rect.top, clip.top), bottom = Math.min(rect.bottom, clip.bottom);
        if (right <= left || bottom <= top) return [];
        const a = clientPointInSvg(svg, left, top), b = clientPointInSvg(svg, right, bottom);
        return a && b ? [{ left: a.x / width, right: b.x / width, top: a.y / height, bottom: b.y / height }] : [];
      });
    }
    // DOM ranges are absent in non-layout renderers. Keep a conservative
    // line layout there instead of treating the entire empty text box as ink.
    const bounds = strokePointBounds(strokeGeometryPoints(annotation.stroke));
    if (!bounds) return [];
    const size = annotation.stroke.text.fontSizePx, lineHeight = size * 1.25;
    return annotation.stroke.text.value.split("\n").flatMap((line, index) => line.trim() ? [{
      left: bounds.left + 2 / width,
      right: Math.min(bounds.right, bounds.left + (2 + line.length * size * .56) / width),
      top: bounds.top + (2 + index * lineHeight) / height,
      bottom: Math.min(bounds.bottom, bounds.top + (2 + (index + 1) * lineHeight) / height),
    }] : []);
  }, []);

  const previewEraseSegment = useCallback(
    (from: StrokePoint, to: StrokePoint) => {
      const svg = svgRef.current;
      const drag = eraseDragRef.current;
      if (!svg || !drag) return;
      const { screenToPageScale, width, height, radiusPx } = drag;
      const points = [from, to];
      const next = new Map(erasePreviewRef.current);
      const localRadius = radiusPx * screenToPageScale;
      const bounds = strokePointBounds(points);
      if (!bounds) return;
      for (const annotation of drag.annotations) {
        const previous = next.get(annotation.id);
        if (annotation.id.startsWith("optimistic-") || previous === "deleted") continue;
        const stroke = previous || annotation.stroke;
        const inkRadius =
          strokeInkPaddingPx(stroke) * screenToPageScale;
        if (!strokeIntersectsEraserBounds(
          stroke,
          bounds,
          (localRadius + inkRadius) / width,
          (localRadius + inkRadius) / height,
        )) continue;
        if (!strokeTouchesEraser({ stroke, from, to, pageWidth: width, pageHeight: height, eraserRadiusPx: radiusPx, screenToPageScale, textBounds: stroke.text?.kind === "text" ? textInkBounds(annotation, width, height) : undefined })) continue;
        if (drag.mode === "entire" || stroke.shape || stroke.text) {
          next.set(annotation.id, "deleted");
          continue;
        }
        const result = eraseStrokeGeometry({
          stroke,
          eraserPoints: points,
          pageWidth: width,
          pageHeight: height,
          eraserRadiusPx: radiusPx,
          screenToPageScale,
        });
        if (result.kind === "rejected") {
          eraseBudgetRejectedRef.current = true;
          continue;
        }
        if (result.kind === "updated") next.set(annotation.id, result.geometry);
        else if (result.kind === "deleted") next.set(annotation.id, "deleted");
      }
      erasePreviewRef.current = next;
      setErasePreview(next);
    },
    [textInkBounds],
  );

  const finishErase = useCallback((commit = true) => {
    const drag = eraseDragRef.current;
    if (!drag) return;
    eraseDragRef.current = null;
    try { drag.captureTarget.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
    const preview = erasePreviewRef.current;
    const rejected = eraseBudgetRejectedRef.current;
    erasePreviewRef.current = new Map();
    eraseBudgetRejectedRef.current = false;
    setErasePreview(new Map());
    if (!commit || !canMutate) return;
    const changes: SavedStrokeMutation[] = drag.annotations.flatMap(annotation => {
      const stroke = preview.get(annotation.id);
      return stroke ? [{ annotation, stroke: stroke === "deleted" ? null : stroke }] : [];
    });
    if (changes.length > 0) void onPartialErase(changes);
    if (rejected) onPartialEraseRejected();
  }, [canMutate, onPartialErase, onPartialEraseRejected]);
  useLayoutEffect(() => { finishEraserRef.current = finishErase; }, [finishErase]);

  useEffect(() => {
    if (!canMutate) finishErase(false);
    else if (!isEraserTool) finishErase();
  }, [canMutate, finishErase, isEraserTool]);

  useEffect(() => () => finishEraserRef.current(), []);

  const beginTransform = useCallback(
    (
      event: ReactPointerEvent<HTMLElement | SVGElement>,
      annotation: AnnotationRecord,
      mode: TransformSession["mode"],
      handle?: ResizeCorner,
    ) => {
      if (!canMutate || annotation.id.startsWith("optimistic-")) return;
      const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
      const bbox = selectionBBox(
        annotation.stroke,
        pageRect.w,
        pageRect.h,
        visualScreenToLocalScale,
      );
      if (!point || !bbox) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail when browser dispatch already ended.
      }
      onSelectAnnotation(annotation.id);
      setTransformSession({
        annotationId: annotation.id,
        initialStroke: annotation.stroke,
        start: { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h },
        bbox,
        mode,
        handle,
        pointerId: event.pointerId,
      });
      setTransformPreview(null);
    },
    [
      canMutate,
      eventToPercent,
      onSelectAnnotation,
      pageRect.h,
      pageRect.w,
      visualScreenToLocalScale,
    ],
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!canMutate) return;
      if (isEraserTool) {
        if (e.button !== 0 || e.isPrimary === false || eraseDragRef.current) return;
        const point = eventToPercent(e);
        const svg = svgRef.current;
        if (!point || !svg || pageRect.w <= 0 || pageRect.h <= 0) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail in synthetic environments.
        }
        eraseDragRef.current = {
          pointerId: e.pointerId, point, mode: eraserMode,
          radiusPx: eraserRadiusPx, screenToPageScale: screenToLocalScale(svg),
          width: pageRect.w, height: pageRect.h,
          annotations: [...annotations], captureTarget: e.currentTarget,
        };
        erasePreviewRef.current = new Map();
        eraseBudgetRejectedRef.current = false;
        onClearSelection();
        previewEraseSegment(point, point);
        return;
      }
      if (isTextToolActive) {
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        setTextDraft({
          kind: activeTool === "callout" ? "callout" : "text",
          xPct: point.xPct,
          yPct: point.yPct,
          value: "",
        });
        return;
      }
      if (!isDrawingToolActive && !isShapeToolActive) return;
      // Drawing tools always start fresh ink; saved-stroke hit targets only
      // mount for select and whole-erase modes.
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
      if (isShapeToolActive) {
        setShapeConstrain(e.shiftKey);
        console.log("[draw:canvas:shape-start]", {
          tool: activeTool,
          pageKey,
          startXPct: point.xPct,
          startYPct: point.yPct,
        });
        onStrokeStart({
          pageKey,
          floorId,
          pageIndex,
          kind: "pen",
          shapeTool: activeTool,
          points: [point],
          pointerId: e.pointerId,
        });
        return;
      }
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
      canMutate,
      eventToPercent,
      floorId,
      isDrawingToolActive,
      isShapeToolActive,
      isTextToolActive,
      onStrokeStart,
      isEraserTool,
      eraserMode,
      eraserRadiusPx,
      annotations,
      onClearSelection,
      pageRect.w,
      pageRect.h,
      pageIndex,
      pageKey,
      previewEraseSegment,
    ],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        if (e.pointerId !== eraseDrag.pointerId) return;
        if (!canMutate) { finishErase(false); return; }
        e.preventDefault();
        const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const event of [...events, e]) {
          const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
          if (!point || point.xPct === eraseDrag.point.xPct && point.yPct === eraseDrag.point.yPct) continue;
          previewEraseSegment(eraseDrag.point, point);
          eraseDrag.point = point;
        }
        return;
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        const point = eventToPercent(e);
        if (!point) return;
        const current = {
          x: point.xPct * pageRect.w,
          y: point.yPct * pageRect.h,
        };
        const transform = transformForSession(
          transformSession,
          current,
          e.shiftKey,
        );
        const stroke = transformStroke(
          transformSession.initialStroke,
          transform,
          pageRect.w,
          pageRect.h,
        );
        if (stroke) {
          setTransformPreview({
            annotationId: transformSession.annotationId,
            stroke,
          });
        } else {
          setTransformPreview(null);
        }
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      const point = eventToPercent(e);
      if (!point) return;
      if (liveStroke.shapeTool) {
        setShapeConstrain(e.shiftKey);
        onStrokePoint(point, e.pointerId);
        return;
      }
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
    [
      eventToPercent,
      canMutate,
      finishErase,
      liveStroke,
      onStrokePoint,
      pageKey,
      pageRect.h,
      pageRect.w,
      previewEraseSegment,
      transformSession,
    ],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        if (e.pointerId !== eraseDrag.pointerId) return;
        if (canMutate) {
          const point = eventToPercent(e);
          if (point) previewEraseSegment(eraseDrag.point, point);
        }
        finishErase();
        return;
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        if (transformPreview) {
          const annotation = annotations.find(
            (candidate) => candidate.id === transformSession.annotationId,
          );
          if (annotation)
            onUpdateAnnotation(annotation, transformPreview.stroke);
        }
        setTransformSession(null);
        setTransformPreview(null);
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (liveStroke.shapeTool) {
        const end = eventToPercent(e);
        setShapeConstrain(false);
        onStrokeEnd(e.pointerId, (stroke) => {
          const start = stroke.points[0];
          if (!start || !end) return null;
          if (
            shapeDragDistancePx({
              start,
              end,
              pageWidth: pageRect.w,
              pageHeight: pageRect.h,
            }) < 4
          ) {
            return null;
          }
          const shapeStroke = shapeDraftStroke({
            tool: stroke.shapeTool!,
            start,
            end,
            constrain: e.shiftKey,
            pageWidth: pageRect.w,
            pageHeight: pageRect.h,
            color: penStyle.color,
            widthPx: penStyle.widthPx,
            lineStyle: penStyle.lineStyle ?? "solid",
          });
          return shapeStroke
            ? { ...stroke, points: shapeStroke.points, shapeStroke }
            : null;
        });
        return;
      }
      onStrokeEnd(e.pointerId);
    },
    [
      liveStroke,
      annotations,
      canMutate,
      finishErase,
      previewEraseSegment,
      onStrokeEnd,
      onUpdateAnnotation,
      transformPreview,
      transformSession,
      eventToPercent,
      pageRect.h,
      pageRect.w,
      penStyle.color,
      penStyle.widthPx,
      penStyle.lineStyle,
    ],
  );

  const handlePointerCancel = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      const drag = eraseDragRef.current;
      if (drag) {
        if (event.pointerId === drag.pointerId) finishErase();
        return;
      }
      setTransformSession(null);
      setTransformPreview(null);
      setShapeConstrain(false);
      if (liveStroke) onStrokeCancel(event.pointerId);
    },
    [finishErase, liveStroke, onStrokeCancel],
  );

  // Live-stroke style — pulled per-tool so the in-progress path looks like
  // the committed style.
  const liveStyle =
    liveStroke?.kind === "highlighter"
      ? { ...HIGHLIGHTER_DEFAULT, ...highlighterStyle }
      : { ...PEN_DEFAULT, ...penStyle };
  const liveShapeStroke =
    liveStroke?.shapeTool && liveStroke.points[0]
      ? shapeDraftStroke({
          tool: liveStroke.shapeTool,
          start: liveStroke.points[0],
          end: liveStroke.points[liveStroke.points.length - 1]!,
          constrain: shapeConstrain,
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          color: penStyle.color,
          widthPx: penStyle.widthPx,
          lineStyle: penStyle.lineStyle ?? "solid",
        })
      : null;
  const selectedAnnotation = annotations.find((annotation) =>
    selectedAnnotationIds.has(annotation.id),
  );
  const selectedStroke =
    selectedAnnotation &&
    transformPreview?.annotationId === selectedAnnotation.id
      ? transformPreview.stroke
      : selectedAnnotation?.stroke;
  const selectedBBox = selectedStroke
    ? selectionBBox(
        selectedStroke,
        pageRect.w,
        pageRect.h,
        visualScreenToLocalScale,
      )
      : null;

  const commitTextDraft = useCallback(() => {
    if (!textDraft) return;
    const value = textDraft.value.trim();
    if (!value || pageRect.w <= 0 || pageRect.h <= 0) {
      setTextDraft(null);
      return;
    }
    const widthPct = Math.min(0.42, Math.max(120 / pageRect.w, 0.22));
    const lines = Math.max(1, value.split("\n").length);
    const heightPct = Math.min(
      0.28,
      Math.max((textStyle.widthPx * 1.5 * lines + 18) / pageRect.h, 0.07),
    );
    const left = Math.min(textDraft.xPct, 1 - widthPct);
    const top = Math.min(textDraft.yPct, 1 - heightPct);
    const points = [
      { xPct: left, yPct: top },
      { xPct: left + widthPct, yPct: top },
      { xPct: left + widthPct, yPct: top + heightPct },
      { xPct: left, yPct: top + heightPct },
      { xPct: left, yPct: top },
    ];
    onTextCreate({
      pageKey,
      floorId,
      pageIndex,
      kind: "pen",
      points,
      pointerId: -1,
      shapeStroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: textStyle.color,
        opacity: textStyle.opacity,
        widthPx: 1,
        text: {
          kind: textDraft.kind,
          value,
          fontSizePx: textStyle.widthPx,
        },
      },
    });
    setTextDraft(null);
  }, [floorId, onTextCreate, pageIndex, pageKey, pageRect.h, pageRect.w, textDraft, textStyle]);
  const selectedResizeCorners = selectedBBox
    ? visibleResizeCorners({
        bbox: selectedBBox,
        screenToLocalScale: visualScreenToLocalScale,
      })
    : [];

  return (
    <>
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
          pointerEvents: rootPointerEvents,
          // Pen/highlighter: crosshair cursor matches place-node UX.
          cursor:
            isDrawingToolActive || isShapeToolActive || isTextToolActive || isEraserTool
              ? "crosshair"
              : isEraserTool
                ? "pointer"
                : "default",
          // Erasing blank canvas passes through the pin overlay, whose pin
          // children stay above us for their authorized smart-delete action.
          zIndex:
            canMutate && isEraserTool ? 49 : canMutate &&
            (isDrawingToolActive ||
              isShapeToolActive ||
              isTextToolActive ||
              isEraserTool ||
              isSelectTool)
              ? 55
              : 5,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={(event) => {
          if (eraseDragRef.current?.pointerId === event.pointerId) finishErase();
        }}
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
        {/* Saved and preview ink. Narrow HTML hit regions own selection/deletion. */}
        {shouldPaintAnnotations
          ? annotations.map((a) => {
              const erased = erasePreview.get(a.id);
              if (erased === "deleted") return null;
              const stroke =
                transformPreview?.annotationId === a.id
                  ? transformPreview.stroke
                  : a.stroke;
              const geometry = erased?.geometry ?? canonicalGeometry(stroke);
              if (stroke.text && geometry?.type === "centerline") {
                const boxPoints = geometry.segments[0] ?? [];
                const xs = boxPoints.map((point) => point.xPct * pageRect.w);
                const ys = boxPoints.map((point) => point.yPct * pageRect.h);
                if (xs.length === 0 || ys.length === 0) return null;
                const left = Math.min(...xs);
                const top = Math.min(...ys);
                const width = Math.max(1, Math.max(...xs) - left);
                const height = Math.max(1, Math.max(...ys) - top);
                return (
                  <g
                    key={a.id}
                    data-annotation-id={a.id}
                    data-annotation-points={strokePointsDataAttribute(stroke.points)}
                    data-annotation-stroke-width={stroke.widthPx}
                    pointerEvents="none"
                  >
                    {stroke.text.kind === "callout" ? (
                      <rect
                        x={left}
                        y={top}
                        width={width}
                        height={height}
                        rx={3}
                        fill="rgba(255,255,255,0.92)"
                        stroke={stroke.color}
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : null}
                    <foreignObject x={left} y={top} width={width} height={height}>
                      <div
                        style={{
                          boxSizing: "border-box",
                          width: "100%",
                          height: "100%",
                          padding: stroke.text.kind === "callout" ? 6 : 2,
                          color: stroke.color,
                          opacity: stroke.opacity,
                          fontFamily: "Helvetica, Arial, sans-serif",
                          fontSize: `${stroke.text.fontSizePx}px`,
                          lineHeight: 1.25,
                          whiteSpace: "pre-wrap",
                          overflow: "hidden",
                        }}
                      >
                        {stroke.text.value}
                      </div>
                    </foreignObject>
                  </g>
                );
              }
              const outline =
                geometry?.type === "outline" ? geometry.polygons : null;
              const path = outline
                ? outlineGeometryToSvgPath(outline, pageRect.w, pageRect.h)
                : geometry?.type === "centerline"
                  ? segmentsToSvgPath(geometry.segments, pageRect.w, pageRect.h)
                  : "";
              return (
                <path
                  key={a.id}
                  data-annotation-id={a.id}
                  data-annotation-points={strokePointsDataAttribute(
                    stroke.points,
                  )}
                  data-annotation-stroke-width={stroke.widthPx}
                  d={path}
                  stroke={outline ? "none" : stroke.color}
                  strokeOpacity={stroke.opacity}
                  strokeWidth={stroke.widthPx}
                  strokeDasharray={
                    stroke.shape
                      ? stroke.lineStyle === "dashed"
                        ? `${stroke.widthPx * 4} ${stroke.widthPx * 2.5}`
                        : stroke.lineStyle === "dotted"
                          ? `0 ${stroke.widthPx * 2.2}`
                          : undefined
                      : undefined
                  }
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill={outline ? stroke.color : "none"}
                  fillOpacity={outline ? stroke.opacity : undefined}
                  fillRule={outline ? "evenodd" : undefined}
                  // Non-scaling stroke keeps the visual width steady regardless of
                  // the outer zoom transform — matches how the user expects ink to
                  // look at any zoom level.
                  vectorEffect="non-scaling-stroke"
                  style={{
                    pointerEvents: "none",
                  }}
                />
              );
            })
          : null}

        {isSelectTool && canMutate && selectedAnnotation && selectedBBox ? (
          <g data-stroke-selection={selectedAnnotation.id} pointerEvents="none">
            <rect
              x={selectedBBox.left}
              y={selectedBBox.top}
              width={selectedBBox.width}
              height={selectedBBox.height}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={selectedBBox.left + selectedBBox.width / 2}
              y1={selectedBBox.top}
              x2={selectedBBox.left + selectedBBox.width / 2}
              y2={selectedBBox.top - 24 * visualScreenToLocalScale}
              stroke="var(--accent)"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ) : null}

        {/* In-progress live stroke — rendered while the user holds pointer down. */}
        {liveStroke && pageRect.w > 0 ? (
          <path
            data-live-stroke=""
            data-live-shape={liveStroke.shapeTool}
            d={
              liveShapeStroke?.geometry?.type === "centerline"
                ? segmentsToSvgPath(
                    liveShapeStroke.geometry.segments,
                    pageRect.w,
                    pageRect.h,
                  )
                : pointsToSvgPath(liveStroke.points, pageRect.w, pageRect.h)
            }
            stroke={liveStyle.color}
            strokeOpacity={liveStyle.opacity}
            strokeWidth={liveStyle.widthPx}
            strokeDasharray={
              liveShapeStroke?.lineStyle === "dashed"
                ? `${liveStyle.widthPx * 4} ${liveStyle.widthPx * 2.5}`
                : liveShapeStroke?.lineStyle === "dotted"
                  ? `0 ${liveStyle.widthPx * 2.2}`
                  : undefined
            }
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ) : null}

        {textDraft && pageRect.w > 0 && pageRect.h > 0 ? (
          <foreignObject
            x={Math.min(textDraft.xPct, 0.72) * pageRect.w}
            y={Math.min(textDraft.yPct, 0.84) * pageRect.h}
            width={Math.min(260, pageRect.w * 0.28)}
            height={Math.min(130, pageRect.h * 0.16)}
            pointerEvents="auto"
          >
            <textarea
              autoFocus
              aria-label={textDraft.kind === "callout" ? "Callout text" : "Text annotation"}
              value={textDraft.value}
              placeholder="Type text…"
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) =>
                setTextDraft((current) =>
                  current ? { ...current, value: event.target.value } : current,
                )
              }
              onBlur={commitTextDraft}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setTextDraft(null);
                }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.currentTarget.blur();
                }
              }}
              style={{
                boxSizing: "border-box",
                width: "100%",
                height: "100%",
                resize: "none",
                border: `1px solid ${textStyle.color}`,
                borderRadius: 3,
                outline: "2px solid var(--accent)",
                background: textDraft.kind === "callout" ? "rgba(255,255,255,.96)" : "rgba(255,255,255,.82)",
                color: textStyle.color,
                padding: 6,
                fontFamily: "Helvetica, Arial, sans-serif",
                fontSize: `${textStyle.widthPx}px`,
                lineHeight: 1.25,
              }}
            />
          </foreignObject>
        ) : null}
      </svg>

      {shouldPaintAnnotations &&
      canMutate &&
      isSelectTool
        ? annotations.flatMap((annotation) => {
            if (
              annotation.id.startsWith("optimistic-") ||
              erasePreview.get(annotation.id) === "deleted"
            ) {
              return [];
            }
            const stroke =
              transformPreview?.annotationId === annotation.id
                ? transformPreview.stroke
                : annotation.stroke;
            return strokeHitRegions(
              stroke,
              pageRect.w,
              pageRect.h,
              visualScreenToLocalScale,
            ).map((region) => (
              <div
                key={`${annotation.id}:${region.index}`}
                data-stroke-hit-segment={`${annotation.id}:${region.index}`}
                style={{
                  position: "absolute",
                  left: region.left,
                  top: region.top,
                  width: region.width,
                  height: region.height,
                  transform: `rotate(${region.angleDeg}deg)`,
                  transformOrigin: "0 50%",
                  cursor: isSelectTool ? "move" : "pointer",
                  pointerEvents: "auto",
                  zIndex: 56,
                }}
                onPointerDown={
                  isSelectTool
                    ? (event) => beginTransform(event, annotation, "move")
                    : undefined
                }
                onPointerMove={(event) =>
                  handlePointerMove(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerUp={(event) =>
                  handlePointerUp(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerCancel={(event) =>
                  handlePointerCancel(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
              />
            ));
          })
        : null}

      {isSelectTool && canMutate && selectedAnnotation && selectedBBox ? (
        <>
          {(
            Object.entries(resizeCornerPoints(selectedBBox)) as Array<
              [ResizeCorner, { x: number; y: number }]
            >
          )
            .filter(([corner]) => selectedResizeCorners.includes(corner))
            .map(([corner, point]) => (
              <button
                key={corner}
                type="button"
                aria-label={`Resize stroke ${corner}`}
                data-selection-handle={corner}
                style={{
                  position: "absolute",
                  left: point.x - 5 * visualScreenToLocalScale,
                  top: point.y - 5 * visualScreenToLocalScale,
                  width: 10 * visualScreenToLocalScale,
                  height: 10 * visualScreenToLocalScale,
                  border: "1px solid var(--accent)",
                  borderRadius: "999px",
                  background: "var(--bg-chrome)",
                  zIndex: 57,
                }}
                onPointerDown={(event) =>
                  beginTransform(event, selectedAnnotation, "resize", corner)
                }
                onPointerMove={(event) =>
                  handlePointerMove(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerUp={(event) =>
                  handlePointerUp(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerCancel={(event) =>
                  handlePointerCancel(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
              />
            ))}
          <button
            type="button"
            aria-label="Rotate stroke"
            data-selection-handle="rotate"
            style={{
              position: "absolute",
              left:
                selectedBBox.left +
                selectedBBox.width / 2 -
                5 * visualScreenToLocalScale,
              top: selectedBBox.top - 29 * visualScreenToLocalScale,
              width: 10 * visualScreenToLocalScale,
              height: 10 * visualScreenToLocalScale,
              border: "1px solid var(--accent)",
              borderRadius: "999px",
              background: "var(--bg-chrome)",
              zIndex: 57,
            }}
            onPointerDown={(event) =>
              beginTransform(event, selectedAnnotation, "rotate")
            }
            onPointerMove={(event) =>
              handlePointerMove(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
            onPointerUp={(event) =>
              handlePointerUp(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
            onPointerCancel={(event) =>
              handlePointerCancel(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
          />
        </>
      ) : null}
    </>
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
