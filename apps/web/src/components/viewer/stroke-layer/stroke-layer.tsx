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
import {
  createAnnotationAction,
  deleteAnnotationAction,
  type AnnotationStroke,
} from "@/app/actions";
import type {
  AnnotationRecord as ServerAnnotationRecord,
  FloorRecord,
} from "@/lib/walkthroughs";
import type { ToolId } from "../viewer-toolbar";
import { pointsToSvgPath, type StrokePoint } from "./stroke-path";

// Style defaults — keep in sync with tiptap-drawing-canvas-tools.ts so users
// see the same look in both surfaces.
const PEN_DEFAULT = {
  color: "#000000",
  opacity: 1,
  widthPx: 2,
} as const;
const HIGHLIGHTER_DEFAULT = {
  color: "#fde047",
  opacity: 0.4,
  widthPx: 12,
} as const;

// Rate-limit `[draw:canvas:stroke-point]` logs — every 10th point only,
// per the diagnostic seam contract in the plan brief.
const POINT_LOG_EVERY_N = 10;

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

type LiveStroke = {
  // We keep a tiny floor-plan-coord stroke in state per page; only the page
  // whose pointerdown fired gets a non-null entry.
  pageKey: string;
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  points: StrokePoint[];
  pointerId: number;
};

export function StrokeLayer({
  walkthroughId,
  floors,
  pageCount,
  activeTool,
  annotationsByPage,
}: StrokeLayerProps) {
  // Optimistic state: locally-added annotations (by id) and locally-deleted
  // ids. Both clear on full reload (matches Phase 03.5 chassis).
  const [optimisticAdded, setOptimisticAdded] = useState<
    ReadonlyMap<string, AnnotationRecord>
  >(new Map());
  const [optimisticDeleted, setOptimisticDeleted] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  // The active in-progress stroke. Single one at a time; pointerup commits.
  const [liveStroke, setLiveStroke] = useState<LiveStroke | null>(null);

  // [draw:canvas:hydrate] — log once on first render with the total stroke
  // count so the Ctrl+Shift+L dump shows what came from the server.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const total = Object.values(annotationsByPage).reduce(
      (n, arr) => n + arr.length,
      0,
    );
    console.log("[draw:canvas:hydrate]", {
      walkthroughId,
      totalStrokes: total,
      pages: Object.keys(annotationsByPage).length,
    });
  }, [annotationsByPage, walkthroughId]);

  // [draw:canvas:tool-active] — fires only when the user switches INTO a
  // drawing tool (pen / highlighter / eraser).
  useEffect(() => {
    if (
      activeTool === "pen" ||
      activeTool === "highlighter" ||
      activeTool === "eraser"
    ) {
      console.log("[draw:canvas:tool-active]", { tool: activeTool });
    }
  }, [activeTool]);

  useEffect(() => {
    function onSelectionChanged(e: Event) {
      const detail = (e as CustomEvent<{ annotationIds?: string[] }>).detail;
      setSelectedAnnotationIds(new Set(detail?.annotationIds ?? []));
    }

    function onAnnotationsDeleted(e: Event) {
      const detail = (e as CustomEvent<{ annotationIds?: string[] }>).detail;
      const annotationIds = detail?.annotationIds ?? [];
      if (annotationIds.length === 0) return;
      setSelectedAnnotationIds((prev) => {
        const next = new Set(prev);
        for (const id of annotationIds) next.delete(id);
        return next;
      });
      setOptimisticDeleted((prev) => {
        const next = new Set(prev);
        for (const id of annotationIds) next.add(id);
        return next;
      });
    }

    window.addEventListener(
      "walkthrough.annotations.selection.changed",
      onSelectionChanged,
    );
    window.addEventListener("walkthrough.annotations.deleted", onAnnotationsDeleted);
    return () => {
      window.removeEventListener(
        "walkthrough.annotations.selection.changed",
        onSelectionChanged,
      );
      window.removeEventListener(
        "walkthrough.annotations.deleted",
        onAnnotationsDeleted,
      );
    };
  }, []);

  // Enumerate all (floorId, pageIndex) pairs. Same as PinLayer.
  const pages = useMemo(() => {
    const result: { floorId: string; pageIndex: number; pageKey: string }[] = [];
    for (const f of floors) {
      const count = pageCount[f.id] ?? 1;
      for (let i = 0; i < count; i++) {
        result.push({ floorId: f.id, pageIndex: i, pageKey: `${f.id}:${i}` });
      }
    }
    return result;
  }, [floors, pageCount]);

  // Merge server-fetched annotations + optimistic adds, minus tombstones.
  const effectiveByPage = useMemo(() => {
    if (optimisticAdded.size === 0 && optimisticDeleted.size === 0) {
      return annotationsByPage;
    }
    const merged: Record<string, AnnotationRecord[]> = {};
    for (const [pageKey, list] of Object.entries(annotationsByPage)) {
      const filtered = optimisticDeleted.size
        ? list.filter((a) => !optimisticDeleted.has(a.id))
        : list;
      merged[pageKey] = filtered;
    }
    for (const a of optimisticAdded.values()) {
      const pageKey = `${a.floor_id ?? "all"}:${a.pageIndex}`;
      if (optimisticDeleted.has(a.id)) continue;
      (merged[pageKey] ??= []).push(a);
    }
    return merged;
  }, [annotationsByPage, optimisticAdded, optimisticDeleted]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("walkthrough.annotations.available.changed", {
        detail: {
          annotationIds: Object.values(effectiveByPage).flatMap((annotations) =>
            annotations.map((annotation) => annotation.id),
          ),
        },
      }),
    );
  }, [effectiveByPage]);

  const handleStrokeFinalized = useCallback(
    async (stroke: LiveStroke) => {
      const style = stroke.kind === "pen" ? PEN_DEFAULT : HIGHLIGHTER_DEFAULT;
      const payload: AnnotationStroke = {
        points: stroke.points.map((p) => ({
          xPct: round4(p.xPct),
          yPct: round4(p.yPct),
        })),
        color: style.color,
        opacity: style.opacity,
        widthPx: style.widthPx,
      };

      // Optimistic insert — render the stroke immediately while the server
      // round-trip lands. Use a temp id; replace with the server id on success.
      const tempId = `optimistic-${cryptoRandomId()}`;
      const nowIso = new Date().toISOString();
      const optimisticRecord: AnnotationRecord = {
        id: tempId,
        walkthrough_id: walkthroughId,
        floor_id: stroke.floorId,
        pageIndex: stroke.pageIndex,
        kind: stroke.kind,
        stroke: payload,
        updated_at: nowIso,
      };
      setOptimisticAdded((prev) => {
        const next = new Map(prev);
        next.set(tempId, optimisticRecord);
        return next;
      });

      console.log("[draw:canvas:stroke-end]", {
        kind: stroke.kind,
        pointCount: stroke.points.length,
        pageKey: stroke.pageKey,
        tempId,
      });

      const result = await createAnnotationAction({
        walkthroughId,
        floorId: stroke.floorId,
        pageIndex: stroke.pageIndex,
        kind: stroke.kind,
        stroke: payload,
      });

      if (result.ok) {
        // Swap temp id for real id in the optimistic map.
        const real: AnnotationRecord = {
          id: result.annotation.id,
          walkthrough_id: result.annotation.walkthroughId,
          floor_id: result.annotation.floorId,
          pageIndex: result.annotation.pageIndex,
          kind: result.annotation.kind,
          stroke: result.annotation.stroke,
          updated_at: result.annotation.updatedAt,
        };
        setOptimisticAdded((prev) => {
          const next = new Map(prev);
          next.delete(tempId);
          next.set(real.id, real);
          return next;
        });
        console.log("[draw:canvas:stroke-saved]", {
          annotationId: real.id,
          kind: real.kind,
          pageKey: stroke.pageKey,
        });
      } else {
        // Roll back the optimistic insert on save failure.
        setOptimisticAdded((prev) => {
          const next = new Map(prev);
          next.delete(tempId);
          return next;
        });
        console.warn("[draw:canvas:stroke-save-failed]", {
          reason: result.reason,
          kind: stroke.kind,
          pageKey: stroke.pageKey,
        });
      }
    },
    [walkthroughId],
  );

  const handleEraseAnnotation = useCallback(
    async (annotationId: string) => {
      console.log("[draw:canvas:erase-clicked]", { annotationId });
      // Optimistic tombstone — disappears instantly.
      setOptimisticDeleted((prev) => {
        const next = new Set(prev);
        next.add(annotationId);
        return next;
      });
      const result = await deleteAnnotationAction({ annotationId });
      if (result.ok) {
        console.log("[draw:canvas:erase-confirmed]", { annotationId });
      } else {
        // Restore on failure.
        setOptimisticDeleted((prev) => {
          const next = new Set(prev);
          next.delete(annotationId);
          return next;
        });
        console.warn("[draw:canvas:erase-failed]", {
          annotationId,
          reason: result.reason,
        });
      }
    },
    [],
  );

  const handleSelectAnnotation = useCallback((annotationId: string) => {
    setSelectedAnnotationIds(new Set([annotationId]));
    window.dispatchEvent(
      new CustomEvent("walkthrough.annotations.selection.changed", {
        detail: { annotationIds: [annotationId] },
      }),
    );
    console.log("[draw:canvas:annotation-selected]", { annotationId });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedAnnotationIds(new Set());
    window.dispatchEvent(
      new CustomEvent("walkthrough.annotations.selection.changed", {
        detail: { annotationIds: [] },
      }),
    );
  }, []);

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
            onStrokeStart={(start) => setLiveStroke(start)}
            onStrokePoint={(point, pointerId) =>
              setLiveStroke((prev) =>
                prev && prev.pointerId === pointerId
                  ? { ...prev, points: [...prev.points, point] }
                  : prev,
              )
            }
            onStrokeEnd={(pointerId) => {
              setLiveStroke((prev) => {
                if (!prev || prev.pointerId !== pointerId) return prev;
                if (prev.points.length > 0) {
                  void handleStrokeFinalized(prev);
                }
                return null;
              });
            }}
            onEraseAnnotation={handleEraseAnnotation}
            onSelectAnnotation={handleSelectAnnotation}
            onClearSelection={handleClearSelection}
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

  const isDrawingTool =
    activeTool === "pen" || activeTool === "highlighter";
  const isEraserTool = activeTool === "eraser";
  const isSelectTool = activeTool === "select";
  const interactive = isDrawingTool || isEraserTool || isSelectTool;
  const shouldPaintAnnotations = isNearViewport || liveStroke !== null;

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
      if (!isDrawingTool) return;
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
      isDrawingTool,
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
        cursor: isDrawingTool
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

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
