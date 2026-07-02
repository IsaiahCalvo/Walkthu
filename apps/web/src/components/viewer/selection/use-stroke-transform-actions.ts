"use client";

// Persistence for committed stroke transforms. Each affected stroke gets an
// optimistic geometry override immediately; the server row updates through
// updateAnnotationAction (owner-scoped RLS, strict stroke validation). A
// failed save rolls that stroke back to its pre-transform geometry without
// disturbing the rest of the batch.

import { useCallback } from "react";
import {
  updateAnnotationAction,
  type AnnotationStroke,
} from "@/app/actions/annotation-actions";

export type StrokeGeometryUpdate = {
  annotationId: string;
  stroke: AnnotationStroke;
  /** Geometry override in effect before this commit (null = server copy). */
  previous: AnnotationStroke | null;
};

export function useStrokeTransformActions({
  setAnnotationGeometry,
  clearAnnotationGeometry,
}: {
  setAnnotationGeometry: (annotationId: string, stroke: AnnotationStroke) => void;
  clearAnnotationGeometry: (annotationId: string) => void;
}) {
  const handleTransformCommitted = useCallback(
    async (updates: StrokeGeometryUpdate[]) => {
      if (updates.length === 0) return;

      for (const update of updates) {
        setAnnotationGeometry(update.annotationId, update.stroke);
      }
      console.log("[draw:canvas:transform-commit]", {
        strokes: updates.length,
      });

      // A thrown action (network drop, aborted fetch) must roll back exactly
      // like an { ok: false } result — an uncaught rejection here would skip
      // the rollback loop for the WHOLE batch and leave every optimistic
      // override applied while the server still has the old geometry.
      const results = await Promise.all(
        updates.map(async (update) => {
          try {
            return {
              update,
              result: await updateAnnotationAction({
                annotationId: update.annotationId,
                stroke: update.stroke,
              }),
            };
          } catch (error) {
            return {
              update,
              result: {
                ok: false as const,
                reason: error instanceof Error ? error.message : String(error),
              },
            };
          }
        }),
      );

      for (const { update, result } of results) {
        if (result.ok) continue;
        // Roll back to the geometry that was live before this commit — a
        // prior successful transform's override when present, otherwise the
        // server copy.
        if (update.previous) {
          setAnnotationGeometry(update.annotationId, update.previous);
        } else {
          clearAnnotationGeometry(update.annotationId);
        }
        console.warn("[draw:canvas:transform-failed]", {
          annotationId: update.annotationId,
          reason: result.reason,
        });
      }
    },
    [clearAnnotationGeometry, setAnnotationGeometry],
  );

  return { handleTransformCommitted };
}
