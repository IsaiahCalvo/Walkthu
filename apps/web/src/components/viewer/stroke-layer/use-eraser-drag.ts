"use client";

// Eraser drag session for one page overlay.
//
// Pointer-down with the eraser tool starts a sweep; every move appends a
// sampled eraser circle and live-recomputes the surviving fragments for the
// strokes the sweep has touched (cookie-cutter subtraction in pixel space —
// see geometry-eraser.ts). The preview map drives rendering during the drag;
// pointer-up hands the accumulated erasures to the caller, which batches the
// whole sweep into ONE server action.
//
// Modes:
//   - "partial": boolean-subtract the swept circles from each hit stroke.
//   - "entire":  any touched stroke disappears wholesale.
//
// The working preview lives in a ref (previewRef) and is published to React
// state as an immutable snapshot after each recompute — geometry runs and
// the pointer-up commit read happen synchronously outside state updaters, so
// StrictMode double-invocation can't double-commit a sweep.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  eraseStrokeGeometry,
  strokeHitByEraser,
  type ErasableStrokeGeometry,
  type EraserCircle,
} from "./geometry-eraser";
import {
  fragmentStrokePayload,
  strokeOutlineRings,
} from "./stroke-layer-model";
import { shapeHitPolylinePct, strokeShapeKind } from "./shape-geometry";
import type { StrokePoint } from "./stroke-path";
import type { EraserMode } from "./stroke-style-store";
import type { StrokeErasure } from "./use-stroke-annotation-actions";

/** annotation id → surviving fragments (null = fully erased / hidden). */
export type EraserPreview = ReadonlyMap<string, AnnotationStroke[] | null>;

const EMPTY_PREVIEW: EraserPreview = new Map();

type EraseSession = {
  pointerId: number;
  /**
   * Pixel space for the whole session: the SVG's LAYOUT size (clientWidth /
   * clientHeight) at pointer-down — the same user-unit space the stroke
   * paths render in, so `radiusPx` and stroke `widthPx` mean the same thing
   * to the boolean geometry as they do on screen. The zoom-layer CSS
   * transform scales both identically, so zoom cancels out.
   */
  rectW: number;
  rectH: number;
  circles: EraserCircle[];
  /** Circles not yet run through the hit/recompute pass. */
  pendingCircles: EraserCircle[];
  lastSample: { x: number; y: number } | null;
  /**
   * Ids already swept-tested. A record that appears mid-drag under a NEW id
   * (a just-drawn stroke's create round-trip landing swaps its optimistic
   * temp id for the server id) is retro-tested against the FULL sweep so the
   * erasure follows the id swap instead of being lost.
   */
  knownIds: Set<string>;
};

export function useEraserDrag({
  enabled,
  mode,
  radiusPx,
  annotations,
  svgRef,
  eventToPercent,
  onCommit,
}: {
  enabled: boolean;
  mode: EraserMode;
  radiusPx: number;
  annotations: AnnotationRecord[];
  svgRef: React.RefObject<SVGSVGElement | null>;
  eventToPercent: (e: React.PointerEvent<SVGSVGElement>) => StrokePoint | null;
  onCommit: (erasures: StrokeErasure[]) => void;
}) {
  const sessionRef = useRef<EraseSession | null>(null);
  const rafRef = useRef<number | null>(null);
  const previewRef = useRef<Map<string, AnnotationStroke[] | null>>(new Map());
  const [preview, setPreview] = useState<EraserPreview>(EMPTY_PREVIEW);
  const [cursorPct, setCursorPct] = useState<StrokePoint | null>(null);

  // Latest annotations without re-binding the pointer handlers per render.
  // Synced in a per-render effect (writing refs during render is a
  // react-hooks/refs violation); pointer events always fire after commit,
  // so the handlers never observe a stale value.
  const annotationsRef = useRef(annotations);
  const modeRef = useRef(mode);

  const clearPreview = useCallback(() => {
    previewRef.current = new Map();
    setPreview((prev) => (prev.size === 0 ? prev : EMPTY_PREVIEW));
  }, []);

  useEffect(() => {
    if (enabled) return;
    // Tool switched away mid-hover/drag: drop any un-committed session. The
    // state resets ride a microtask because react-hooks/set-state-in-effect
    // rejects synchronous setState in an effect body; the refs clear
    // immediately so no pointer event can extend the dead session.
    sessionRef.current = null;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      clearPreview();
      setCursorPct(null);
    });
    return () => {
      cancelled = true;
    };
  }, [clearPreview, enabled]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  const recomputePreview = useCallback(() => {
    rafRef.current = null;
    const session = sessionRef.current;
    if (!session) return;
    const newCircles = session.pendingCircles;
    session.pendingCircles = [];
    const { rectW, rectH } = session;

    const working = previewRef.current;
    let changed = false;

    // Reconcile id churn before hit-testing: replaceOptimisticAnnotation can
    // swap a just-drawn stroke's temp id for its server id mid-drag. Preview
    // entries whose record vanished are dropped; the retro-test below
    // re-captures the same ink under its new id (identical geometry, same
    // sweep), so the erasure survives the swap and the stroke doesn't flash
    // back mid-drag.
    const currentIds = new Set<string>();
    for (const annotation of annotationsRef.current) {
      currentIds.add(annotation.id);
    }
    for (const id of [...working.keys()]) {
      if (currentIds.has(id)) continue;
      working.delete(id);
      changed = true;
    }

    for (const annotation of annotationsRef.current) {
      if (working.get(annotation.id) === null) continue; // already fully gone
      // Records that appeared after pointer-down get tested against the
      // whole sweep, not just the unprocessed samples.
      const isNew = !session.knownIds.has(annotation.id);
      if (isNew) session.knownIds.add(annotation.id);
      const hitCircles = isNew ? session.circles : newCircles;
      if (hitCircles.length === 0) continue;
      const geometry = toErasableGeometry(annotation);
      if (!strokeHitByEraser(geometry, rectW, rectH, hitCircles)) continue;

      changed = true;
      // Shapes always erase whole — partial cookie-cutter of a rect/ellipse/
      // line/arrow is out of scope. A touched shape disappears wholesale
      // regardless of the eraser's partial/entire mode.
      if (modeRef.current === "entire" || isShapeAnnotation(annotation)) {
        working.set(annotation.id, null);
        continue;
      }
      // Recompute from the ORIGINAL stroke with every circle of the sweep so
      // repeated passes stay idempotent instead of compounding float error
      // fragment-over-fragment.
      const result = eraseStrokeGeometry(geometry, rectW, rectH, session.circles);
      if (!result.changed) {
        changed = working.delete(annotation.id) || changed;
        continue;
      }
      if (result.fragments.length === 0) {
        working.set(annotation.id, null);
        continue;
      }
      working.set(
        annotation.id,
        result.fragments.map((fragment) =>
          fragmentStrokePayload({
            source: annotation.stroke,
            points: fragment.points,
            rings: fragment.rings,
          }),
        ),
      );
    }
    if (changed) setPreview(new Map(working));
  }, []);

  const scheduleRecompute = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(recomputePreview);
  }, [recomputePreview]);

  useEffect(() => {
    annotationsRef.current = annotations;
    modeRef.current = mode;
    // An id swap can land mid-drag with no new samples arriving (pointer held
    // still); schedule a reconcile pass so the preview re-keys immediately.
    if (sessionRef.current) scheduleRecompute();
  });

  const appendSample = useCallback(
    (point: StrokePoint) => {
      const session = sessionRef.current;
      if (!session) return;
      const x = point.xPct * session.rectW;
      const y = point.yPct * session.rectH;
      const last = session.lastSample;
      // Sample spacing r/3 keeps the swept union gap-free while bounding the
      // circle count on long drags.
      const minStep = Math.max(1, radiusPx / 3);
      if (last && Math.hypot(x - last.x, y - last.y) < minStep) return;
      session.lastSample = { x, y };
      const circle: EraserCircle = { x, y, r: radiusPx };
      session.circles.push(circle);
      session.pendingCircles.push(circle);
      scheduleRecompute();
    },
    [radiusPx, scheduleRecompute],
  );

  const handleEraserPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled) return;
      const point = eventToPercent(e);
      const svg = svgRef.current;
      if (!point || !svg) return;
      const rectW = svg.clientWidth;
      const rectH = svg.clientHeight;
      if (rectW <= 0 || rectH <= 0) return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* setPointerCapture can throw on some browsers; ignore. */
      }
      previewRef.current = new Map();
      sessionRef.current = {
        pointerId: e.pointerId,
        rectW,
        rectH,
        circles: [],
        pendingCircles: [],
        lastSample: null,
        knownIds: new Set(
          annotationsRef.current.map((annotation) => annotation.id),
        ),
      };
      setCursorPct(point);
      appendSample(point);
    },
    [appendSample, enabled, eventToPercent, svgRef],
  );

  const handleEraserPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled) return;
      const point = eventToPercent(e);
      if (!point) return;
      setCursorPct(point);
      const session = sessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      appendSample(point);
    },
    [appendSample, enabled, eventToPercent],
  );

  const handleEraserPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const session = sessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      // Flush samples still waiting on the next animation frame AND reconcile
      // id churn (a create round-trip may have landed since the last frame)
      // so the commit reflects the full sweep under current record ids.
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      recomputePreview();
      sessionRef.current = null;

      const byId = new Map(
        annotationsRef.current.map((annotation) => [annotation.id, annotation]),
      );
      const erasures: StrokeErasure[] = [];
      for (const [annotationId, fragments] of previewRef.current) {
        const annotation = byId.get(annotationId);
        if (!annotation) continue;
        erasures.push({ annotation, fragments: fragments ?? [] });
      }
      // Commit before clearing the preview: the caller applies its optimistic
      // tombstones/fragment records in this same event tick, so the original
      // strokes never flash back.
      if (erasures.length > 0) onCommit(erasures);
      clearPreview();
    },
    [clearPreview, onCommit, recomputePreview],
  );

  const handleEraserPointerLeave = useCallback(() => {
    if (!sessionRef.current) setCursorPct(null);
  }, []);

  return {
    preview,
    cursorPct,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerLeave,
  };
}

function toErasableGeometry(annotation: AnnotationRecord): ErasableStrokeGeometry {
  const shapeKind = strokeShapeKind(annotation.stroke);
  // Shapes hit-test on their rendered border (rect perimeter, ellipse
  // sampled loop, line/arrow segment) so the eraser catches a touch anywhere
  // on the outline, not just the anchor points. Partial erase of shapes is
  // out of scope — they erase whole (see isShapeAnnotation gate in the
  // recompute pass), so we never cookie-cut this polyline.
  if (shapeKind) {
    return {
      points: shapeHitPolylinePct(shapeKind, annotation.stroke.points ?? []),
      widthPx: annotation.stroke.widthPx,
      outlineRings: null,
    };
  }
  return {
    points: annotation.stroke.points ?? [],
    widthPx: annotation.stroke.widthPx,
    outlineRings: strokeOutlineRings(annotation.stroke),
  };
}

function isShapeAnnotation(annotation: AnnotationRecord): boolean {
  return strokeShapeKind(annotation.stroke) !== null;
}
