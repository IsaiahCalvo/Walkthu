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
//   - active tool === "eraser": drag sweeps a radius cursor; touched strokes
//     are cookie-cutter subtracted live (partial mode) or removed wholesale
//     (entire mode); pointer-up commits the sweep in one batched action.
//   - any other tool: pointer-events:none so PinLayer / smart-delete still work.
//
// Stroke color/width come from the shared style store (toolbar pickers);
// defaults keep parity with tiptap-drawing-canvas-tools.ts (pen #000 2px,
// highlighter #fde047 40% 12px).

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
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  addWalkthroughEventListener,
} from "@/lib/walkthrough-events";
import { StrokeSelectionLayer } from "../selection/stroke-selection-layer";
import { useStrokeTransformActions } from "../selection/use-stroke-transform-actions";
import { useIsReadonly } from "../viewer-mode";
import type { ToolId } from "../viewer-toolbar";
import type { AnnotationHistoryAction, BatchMember } from "./annotation-history";
import { useAnnotationHistoryApply } from "./use-annotation-history-actions";
import { useUndoStack } from "./use-undo-stack";
import {
  onUndoRedoRequest,
  publishUndoRedoState,
} from "./undo-command-bus";
import {
  isRedoKeyEvent,
  isUndoKeyEvent,
  shouldIgnoreViewerHotkeyTarget,
} from "../viewer-hotkeys";
import {
  shapeDraftPoints,
  shapeHitPolylinePct,
  shapeSvgPath,
  strokeShapeKind,
  type ShapeKind,
} from "./shape-geometry";
import {
  outlineToSvgPath,
  pointsToSmoothSvgPath,
  type StrokePoint,
} from "./stroke-path";
import {
  POINT_LOG_EVERY_N,
  annotationHydrationSummary,
  enumerateStrokeLayerPages,
  isDrawingTool,
  isShapeLayerTool,
  isStrokeLayerTool,
  liveStrokeForShapeTool,
  strokeOutlineRings,
  toolOpacityForKind,
  type LiveStroke,
} from "./stroke-layer-model";
import { useStrokeStyles, type StrokeStyleState } from "./stroke-style-store";
import { useEraserDrag } from "./use-eraser-drag";
import { useLiveStrokeState } from "./use-live-stroke-state";
import {
  useStrokeAnnotationActions,
  type StrokeErasure,
} from "./use-stroke-annotation-actions";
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
    geometryOverrides,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    selectAnnotation,
    replaceSelection,
    clearSelection,
    setAnnotationGeometry,
    clearAnnotationGeometry,
    loadPageAnnotations,
  } = useStrokeAnnotationState(annotationsByPage, {
    walkthroughId,
    lazyLoad: !isReadonly,
  });

  // Keep the latest effective records reachable from event/hotkey callbacks
  // (delete snapshotting, transform before/after) without re-subscribing.
  const effectiveByPageRef = useRef(effectiveByPage);
  useEffect(() => {
    effectiveByPageRef.current = effectiveByPage;
  }, [effectiveByPage]);

  // ── Undo/redo stack (audit §5) ──────────────────────────────────────────
  // One stack across every annotation mutation. The apply bridge drives the
  // same optimistic primitives + server actions the live tools use.
  const historyPrimitives = useMemo(
    () => ({
      addOptimisticAnnotation,
      removeOptimisticAnnotation,
      markAnnotationDeleted,
      restoreAnnotationDeleted,
      setAnnotationGeometry,
      clearAnnotationGeometry,
    }),
    [
      addOptimisticAnnotation,
      clearAnnotationGeometry,
      markAnnotationDeleted,
      removeOptimisticAnnotation,
      restoreAnnotationDeleted,
      setAnnotationGeometry,
    ],
  );
  const applyHistoryAction = useAnnotationHistoryApply(historyPrimitives);
  const { commit, undo, redo, reset, canUndo, canRedo } = useUndoStack({
    applyAction: applyHistoryAction,
  });

  // Readonly share view never mutates, so it never records history.
  const commitHistory = useCallback(
    (action: AnnotationHistoryAction) => {
      if (isReadonly) return;
      commit(action);
    },
    [commit, isReadonly],
  );

  // Clear the stack when the walkthrough changes (matches optimistic-state
  // reset in use-stroke-annotation-state).
  const previousWalkthroughIdRef = useRef(walkthroughId);
  useEffect(() => {
    if (previousWalkthroughIdRef.current === walkthroughId) return;
    previousWalkthroughIdRef.current = walkthroughId;
    reset();
  }, [reset, walkthroughId]);

  const { handleStrokeFinalized, handleEraseCommitted } =
    useStrokeAnnotationActions({
      walkthroughId,
      addOptimisticAnnotation,
      replaceOptimisticAnnotation,
      removeOptimisticAnnotation,
      markAnnotationDeleted,
      restoreAnnotationDeleted,
      onCommitHistory: commitHistory,
    });

  const strokeStyles = useStrokeStyles();

  // Selection transforms (move/resize/rotate) — geometry rewrites persist per
  // stroke with per-stroke rollback on failure.
  const { handleTransformCommitted } = useStrokeTransformActions({
    setAnnotationGeometry,
    clearAnnotationGeometry,
    onCommitHistory: commitHistory,
  });
  const geometryOverridesRef = useRef(geometryOverrides);
  useEffect(() => {
    geometryOverridesRef.current = geometryOverrides;
  }, [geometryOverrides]);
  const handleCommitTransform = useCallback(
    (updates: Array<{ annotationId: string; stroke: AnnotationStroke }>) => {
      // Snapshot each stroke's pre-transform record so undo can revert its
      // geometry exactly. The "before" geometry is whatever is live right now
      // (a prior override if present, else the record's current stroke) — read
      // it before the transform hook writes the new override.
      const byId = new Map<string, AnnotationRecord>();
      for (const list of Object.values(effectiveByPageRef.current)) {
        for (const record of list) byId.set(record.id, record);
      }
      void handleTransformCommitted(
        updates.map((update) => {
          const before = byId.get(update.annotationId);
          const previous =
            geometryOverridesRef.current.get(update.annotationId) ?? null;
          return {
            ...update,
            previous,
            beforeRecord: before,
            afterRecord: before
              ? {
                  ...before,
                  stroke: update.stroke as AnnotationRecord["stroke"],
                }
              : undefined,
          };
        }),
      );
    },
    [handleTransformCommitted],
  );

  // Capture selection deletes for the undo stack. Delete/Backspace is owned by
  // the pin-layer smart-delete handler (it also deletes pins), which dispatches
  // walkthrough.annotations.deleted. We snapshot the affected stroke records
  // HERE — the stroke layer holds them — and record one undo command so the
  // whole multi-delete reverses in a single keystroke. (Node smart-delete
  // cascades are out of scope, audit §5: those are the pin layer's own path.)
  useEffect(() => {
    if (isReadonly) return;
    return addWalkthroughEventListener(
      "walkthrough.annotations.deleted",
      (event) => {
        const ids = event.detail?.annotationIds ?? [];
        if (ids.length === 0) return;
        const byId = new Map<string, AnnotationRecord>();
        for (const list of Object.values(effectiveByPageRef.current)) {
          for (const record of list) byId.set(record.id, record);
        }
        // Only record rows we can snapshot AND that have a real server id —
        // an optimistic-only stroke has nothing to restore server-side.
        const deleted: AnnotationRecord[] = [];
        for (const id of ids) {
          const record = byId.get(id);
          if (!record || record.id.startsWith("optimistic-")) continue;
          deleted.push(record);
        }
        if (deleted.length === 1) {
          commitHistory({ type: "delete", record: deleted[0]! });
        } else if (deleted.length > 1) {
          const members: BatchMember[] = deleted.map((record) => ({
            removed: [record],
            added: [],
          }));
          commitHistory({ type: "batch", members });
        }
      },
    );
  }, [commitHistory, isReadonly]);

  // Toolbar bridge + keyboard hotkeys. The toolbar (a sibling of the canvas in
  // walkthrough-viewer) requests undo/redo through the command bus; we publish
  // availability back so its buttons can disable. Hotkeys use the ported
  // Cmd/Ctrl+Z / Shift+Z / Y predicates behind the shared ignore-target guard.
  useEffect(() => {
    if (isReadonly) return;
    return onUndoRedoRequest((request) => {
      if (request === "undo") void undo();
      else void redo();
    });
  }, [isReadonly, redo, undo]);

  useEffect(() => {
    publishUndoRedoState({ canUndo, canRedo });
  }, [canRedo, canUndo]);

  useEffect(() => {
    if (isReadonly) return;
    function onKeyDown(event: KeyboardEvent) {
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (isUndoKeyEvent(event)) {
        event.preventDefault();
        void undo();
      } else if (isRedoKeyEvent(event)) {
        event.preventDefault();
        void redo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isReadonly, redo, undo]);

  // Strokes being live-transformed render in the selection layer; the base
  // layer hides those ids so the drag never shows a double image.
  const [transformingIds, setTransformingIds] = useState<{
    pageKey: string;
    ids: ReadonlySet<string>;
  } | null>(null);
  const handleTransformingIdsChange = useCallback(
    (pageKey: string, ids: ReadonlySet<string> | null) => {
      setTransformingIds((prev) => {
        if (ids === null) {
          return prev && prev.pageKey === pageKey ? null : prev;
        }
        return { pageKey, ids };
      });
    },
    [],
  );

  // Share-mode defense in depth: even if a mutation tool is activated
  // programmatically (hotkey dispatch), the readonly layer treats it as
  // select so no draw/erase pointer handlers ever engage.
  const effectiveTool: ToolId =
    isReadonly && isStrokeLayerTool(activeTool) ? "select" : activeTool;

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
            activeTool={effectiveTool}
            strokeStyles={strokeStyles}
            annotations={effectiveByPage[pageKey] ?? []}
            selectedAnnotationIds={selectedAnnotationIds}
            hiddenAnnotationIds={
              transformingIds && transformingIds.pageKey === pageKey
                ? transformingIds.ids
                : null
            }
            liveStroke={
              liveStroke && liveStroke.pageKey === pageKey ? liveStroke : null
            }
            onStrokeStart={handleStrokeStart}
            onStrokePoint={handleStrokePoint}
            onStrokeEnd={handleStrokeEnd}
            onEraseCommitted={handleEraseCommitted}
            onSelectAnnotation={selectAnnotation}
            onClearSelection={clearSelection}
            onPageRendered={loadPageAnnotations}
          />
          <StrokeSelectionLayer
            pageKey={pageKey}
            isSelectTool={effectiveTool === "select"}
            readonly={isReadonly}
            annotations={effectiveByPage[pageKey] ?? []}
            selectedAnnotationIds={selectedAnnotationIds}
            onReplaceSelection={replaceSelection}
            onCommitTransform={handleCommitTransform}
            onTransformingIdsChange={handleTransformingIdsChange}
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
  strokeStyles: StrokeStyleState;
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  /** Ids currently live-transforming in the selection layer — hidden here so
      the drag preview is the only visible copy. */
  hiddenAnnotationIds: ReadonlySet<string> | null;
  liveStroke: LiveStroke | null;
  onStrokeStart: (stroke: LiveStroke) => void;
  onStrokePoint: (point: StrokePoint, pointerId: number) => void;
  onStrokeEnd: (
    pointerId: number,
    resolveShape?: (stroke: LiveStroke) => LiveStroke | null,
  ) => void;
  onEraseCommitted: (erasures: StrokeErasure[]) => void;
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
  strokeStyles,
  annotations,
  selectedAnnotationIds,
  hiddenAnnotationIds,
  liveStroke,
  onStrokeStart,
  onStrokePoint,
  onStrokeEnd,
  onEraseCommitted,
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
  const isShapeToolActive = isShapeLayerTool(activeTool);
  const isEraserTool = activeTool === "eraser";
  const isSelectTool = activeTool === "select";
  const interactive =
    isDrawingToolActive || isShapeToolActive || isEraserTool || isSelectTool;
  const shouldPaintAnnotations = isNearViewport || liveStroke !== null;
  // Latest Shift state during a shape drag. The ref feeds the pointer-up handler
  // (final anchor frame) without re-rendering per keypress; the state feeds the
  // live-preview render, which already re-renders on every pointer move where
  // Shift is re-sampled. Both are written together in the pointer handlers.
  const shiftDownRef = useRef(false);
  const [shiftDown, setShiftDown] = useState(false);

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

  // Eraser drag session — sweeps eraser circles, live-previews the surviving
  // fragments, and batches the whole sweep into one commit on pointer-up.
  const {
    preview: eraserPreview,
    cursorPct: eraserCursorPct,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerLeave,
  } = useEraserDrag({
    enabled: isEraserTool,
    mode: strokeStyles.eraser.mode,
    radiusPx: strokeStyles.eraser.radiusPx,
    annotations,
    svgRef,
    eventToPercent,
    onCommit: onEraseCommitted,
  });

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (isEraserTool) {
        handleEraserPointerDown(e);
        return;
      }
      if (!isDrawingToolActive && !isShapeToolActive) return;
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
      shiftDownRef.current = e.shiftKey;
      setShiftDown(e.shiftKey);

      // Shape tools: shapes reuse the pen color/width slot. The live stroke
      // tracks only [origin, cursor]; the anchor frame is derived on render
      // and at pointer-up.
      if (isShapeToolActive) {
        const shapeStroke = liveStrokeForShapeTool(activeTool, {
          pageKey,
          floorId,
          pageIndex,
          points: [point],
          pointerId: e.pointerId,
          style: {
            color: strokeStyles.pen.color,
            widthPx: strokeStyles.pen.widthPx,
          },
        });
        if (!shapeStroke) return;
        console.log("[draw:canvas:shape-start]", {
          tool: activeTool,
          pageKey,
          startXPct: point.xPct,
          startYPct: point.yPct,
        });
        onStrokeStart(shapeStroke);
        return;
      }

      console.log("[draw:canvas:stroke-start]", {
        kind: activeTool,
        pageKey,
        startXPct: point.xPct,
        startYPct: point.yPct,
      });
      const kind = activeTool === "pen" ? "pen" : "highlighter";
      // Snapshot the picker style at stroke start so mid-stroke changes
      // don't restyle in-progress ink.
      const toolStyle =
        kind === "pen" ? strokeStyles.pen : strokeStyles.highlighter;
      onStrokeStart({
        pageKey,
        floorId,
        pageIndex,
        kind,
        points: [point],
        pointerId: e.pointerId,
        style: { color: toolStyle.color, widthPx: toolStyle.widthPx },
      });
    },
    [
      activeTool,
      eventToPercent,
      floorId,
      handleEraserPointerDown,
      isDrawingToolActive,
      isEraserTool,
      isShapeToolActive,
      onStrokeStart,
      pageIndex,
      pageKey,
      strokeStyles.highlighter,
      strokeStyles.pen,
    ],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (isEraserTool) {
        handleEraserPointerMove(e);
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      const point = eventToPercent(e);
      if (!point) return;
      shiftDownRef.current = e.shiftKey;
      setShiftDown(e.shiftKey);
      // Shapes: just track [origin, cursor]; no rate-limited point logging.
      if (liveStroke.shape) {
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
      handleEraserPointerMove,
      isEraserTool,
      liveStroke,
      onStrokePoint,
      pageKey,
    ],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (isEraserTool) {
        handleEraserPointerUp(e);
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      // Shapes resolve their raw [origin, cursor] drag into the final anchor
      // frame here — where the page rect and Shift state are known — and
      // discard accidental click-sized drags.
      onStrokeEnd(e.pointerId, (stroke) =>
        resolveShapeLiveStroke(stroke, pageRect, shiftDownRef.current),
      );
    },
    [handleEraserPointerUp, isEraserTool, liveStroke, onStrokeEnd, pageRect],
  );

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
        // Pen/highlighter/shapes: crosshair cursor matches place-node UX.
        // Eraser hides the native cursor — the SVG radius circle IS the cursor.
        cursor:
          isDrawingToolActive || isShapeToolActive
            ? "crosshair"
            : isEraserTool
              ? "none"
              : "default",
        // Sit above the page bitmap, below the pin overlay (which uses
        // higher z-index via PinLayer's tailwind classes).
        zIndex: 5,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={isEraserTool ? handleEraserPointerLeave : undefined}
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
      {/* Existing strokes. During an eraser drag, strokes the sweep touched
          render their surviving fragments from the preview map instead
          (null preview = fully erased, hidden). Select tool keeps per-path
          click targets; the eraser hit-tests geometrically on the root SVG. */}
      {shouldPaintAnnotations
        ? annotations.map((a) => {
            if (hiddenAnnotationIds?.has(a.id)) return null;
            const previewFragments = eraserPreview.get(a.id);
            if (previewFragments === null) return null;
            if (previewFragments !== undefined) {
              return previewFragments.map((fragment, i) => (
                <AnnotationStrokePath
                  key={`${a.id}::preview-${i}`}
                  stroke={fragment as AnnotationRecord["stroke"]}
                  pageW={pageRect.w}
                  pageH={pageRect.h}
                  selected={false}
                  clickable={false}
                />
              ));
            }
            return (
              <AnnotationStrokePath
                key={a.id}
                annotationId={a.id}
                stroke={a.stroke}
                pageW={pageRect.w}
                pageH={pageRect.h}
                selected={selectedAnnotationIds.has(a.id)}
                clickable={isSelectTool}
                onClick={(e) => {
                  if (!isSelectTool) return;
                  e.stopPropagation();
                  onSelectAnnotation(a.id);
                }}
              />
            );
          })
        : null}

      {/* In-progress live stroke — rendered while the user holds pointer
          down, styled from the snapshot taken at stroke start. Shapes derive
          their live frame from [origin, cursor] + the current Shift state. */}
      {liveStroke && pageRect.w > 0 ? (
        liveStroke.shape ? (
          <path
            data-live-stroke=""
            data-live-shape={liveStroke.shape}
            d={shapeSvgPath({
              kind: liveStroke.shape,
              points: shapeDraftPoints({
                kind: liveStroke.shape,
                startPct: liveStroke.points[0]!,
                endPct: liveStroke.points[liveStroke.points.length - 1]!,
                constrain: shiftDown,
                pageW: pageRect.w,
                pageH: pageRect.h,
              }),
              pageW: pageRect.w,
              pageH: pageRect.h,
              widthPx: liveStroke.style.widthPx,
            })}
            stroke={liveStroke.style.color}
            strokeWidth={liveStroke.style.widthPx}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ) : (
          <path
            data-live-stroke=""
            d={pointsToSmoothSvgPath(liveStroke.points, pageRect.w, pageRect.h)}
            stroke={liveStroke.style.color}
            strokeOpacity={toolOpacityForKind(liveStroke.kind)}
            strokeWidth={liveStroke.style.widthPx}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )
      ) : null}

      {/* Eraser radius cursor — drawn in page user-units so it covers
          exactly the area the boolean geometry will subtract. */}
      {isEraserTool && eraserCursorPct && pageRect.w > 0 ? (
        <circle
          data-eraser-cursor=""
          cx={eraserCursorPct.xPct * pageRect.w}
          cy={eraserCursorPct.yPct * pageRect.h}
          r={strokeStyles.eraser.radiusPx}
          fill="rgba(255,255,255,0.35)"
          stroke="rgba(20,20,20,0.9)"
          strokeWidth={1.25}
          pointerEvents="none"
        />
      ) : null}
    </svg>
  );
}

// One committed stroke (or eraser-preview fragment). Post-erase strokes carry
// an outline polygon and render as a FILLED path (the ribbon shape with the
// eraser bites cut out); everything else renders as a smoothed stroked path.
function AnnotationStrokePath({
  annotationId,
  stroke,
  pageW,
  pageH,
  selected,
  clickable,
  onClick,
}: {
  /** Omitted for eraser-preview fragments so marquee hit-testing never sees
      transient geometry. */
  annotationId?: string;
  stroke: AnnotationRecord["stroke"];
  pageW: number;
  pageH: number;
  selected: boolean;
  clickable: boolean;
  onClick?: (e: React.MouseEvent<SVGPathElement>) => void;
}) {
  const outlineRings = strokeOutlineRings(stroke);
  const shapeKind = strokeShapeKind(stroke);
  // Marquee hit-testing reads `data-annotation-points` as an open polyline
  // (see doesRectIntersectPolyline in marquee-selection.ts). For shapes the raw
  // anchor points are an OPEN corner list (rect) or 4 bbox corners (ellipse),
  // which mis-tests the closing edge / diverges from the curve — so publish the
  // real border polyline the eraser already uses instead.
  const marqueePoints = shapeKind
    ? shapeHitPolylinePct(shapeKind, stroke.points)
    : stroke.points;
  const dataAttributes =
    annotationId !== undefined
      ? {
          "data-annotation-id": annotationId,
          "data-annotation-points": strokePointsDataAttribute(marqueePoints),
          "data-annotation-stroke-width": stroke.widthPx,
        }
      : {};
  const interactionStyle = {
    // Each path needs its own pointer-events to be a click target (the SVG
    // container's pointer-events:auto isn't inherited by children when the
    // children are SVG paths drawing fill:none).
    pointerEvents: clickable ? ("auto" as const) : ("none" as const),
    cursor: clickable ? ("pointer" as const) : ("default" as const),
  };

  // Shape strokes: render the shape from its anchor frame. Always fill:none so
  // the border strokes like ink; selection thickens/dashes the same border.
  if (shapeKind) {
    return (
      <path
        {...dataAttributes}
        data-annotation-shape={shapeKind}
        d={shapeSvgPath({
          kind: shapeKind,
          points: stroke.points,
          pageW,
          pageH,
          widthPx: stroke.widthPx,
        })}
        stroke={stroke.color}
        strokeOpacity={stroke.opacity}
        strokeWidth={selected ? stroke.widthPx + 4 : stroke.widthPx}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={selected ? "6 4" : undefined}
        vectorEffect="non-scaling-stroke"
        style={interactionStyle}
        onClick={onClick}
      />
    );
  }

  if (outlineRings) {
    return (
      <path
        {...dataAttributes}
        d={outlineToSvgPath(outlineRings, pageW, pageH)}
        fill={stroke.color}
        fillOpacity={stroke.opacity}
        fillRule="evenodd"
        stroke={selected ? stroke.color : "none"}
        strokeWidth={selected ? 2 : 0}
        strokeDasharray={selected ? "6 4" : undefined}
        vectorEffect="non-scaling-stroke"
        style={interactionStyle}
        onClick={onClick}
      />
    );
  }

  return (
    <path
      {...dataAttributes}
      d={pointsToSmoothSvgPath(stroke.points, pageW, pageH)}
      stroke={stroke.color}
      strokeOpacity={stroke.opacity}
      strokeWidth={selected ? stroke.widthPx + 4 : stroke.widthPx}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      strokeDasharray={selected ? "6 4" : undefined}
      vectorEffect="non-scaling-stroke"
      style={interactionStyle}
      onClick={onClick}
    />
  );
}

// Drags shorter than this (screen px at pointer-up) are treated as accidental
// clicks and discarded instead of creating a degenerate shape.
const MIN_SHAPE_DRAG_PX = 4;

// Resolve a shape live stroke's raw [origin, cursor] drag into its final
// anchor frame, or null if the drag was too small to be intentional. Runs at
// pointer-up where the page rect + Shift state are known.
function resolveShapeLiveStroke(
  stroke: LiveStroke,
  pageRect: { w: number; h: number },
  constrain: boolean,
): LiveStroke | null {
  const kind = stroke.shape as ShapeKind | undefined;
  if (!kind) return stroke;
  const start = stroke.points[0];
  const end = stroke.points[stroke.points.length - 1];
  if (!start || !end) return null;
  const dxPx = (end.xPct - start.xPct) * (pageRect.w || 1);
  const dyPx = (end.yPct - start.yPct) * (pageRect.h || 1);
  if (Math.hypot(dxPx, dyPx) < MIN_SHAPE_DRAG_PX) return null;
  const points = shapeDraftPoints({
    kind,
    startPct: start,
    endPct: end,
    constrain,
    pageW: pageRect.w,
    pageH: pageRect.h,
  });
  return { ...stroke, points };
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
