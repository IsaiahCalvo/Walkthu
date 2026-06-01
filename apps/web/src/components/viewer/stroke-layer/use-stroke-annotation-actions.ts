"use client";

import { useCallback } from "react";
import {
  createAnnotationAction,
  deleteAnnotationAction,
} from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  optimisticAnnotationRecord,
  savedAnnotationToRecord,
  strokePayloadForLiveStroke,
  type LiveStroke,
} from "./stroke-layer-model";

export function useStrokeAnnotationActions({
  walkthroughId,
  addOptimisticAnnotation,
  replaceOptimisticAnnotation,
  removeOptimisticAnnotation,
  markAnnotationDeleted,
  restoreAnnotationDeleted,
}: {
  walkthroughId: string;
  addOptimisticAnnotation: (annotation: AnnotationRecord) => void;
  replaceOptimisticAnnotation: (
    tempId: string,
    annotation: AnnotationRecord,
  ) => void;
  removeOptimisticAnnotation: (annotationId: string) => void;
  markAnnotationDeleted: (annotationId: string) => void;
  restoreAnnotationDeleted: (annotationId: string) => void;
}) {
  const handleStrokeFinalized = useCallback(
    async (stroke: LiveStroke) => {
      const payload = strokePayloadForLiveStroke(stroke);

      // Optimistic insert — render the stroke immediately while the server
      // round-trip lands. Use a temp id; replace with the server id on success.
      const tempId = `optimistic-${cryptoRandomId()}`;
      const optimisticRecord = optimisticAnnotationRecord({
        id: tempId,
        walkthroughId,
        stroke,
        payload,
        updatedAt: new Date().toISOString(),
      });
      addOptimisticAnnotation(optimisticRecord);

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
        const real = savedAnnotationToRecord(result.annotation);
        replaceOptimisticAnnotation(tempId, real);
        console.log("[draw:canvas:stroke-saved]", {
          annotationId: real.id,
          kind: real.kind,
          pageKey: stroke.pageKey,
        });
      } else {
        // Roll back the optimistic insert on save failure.
        removeOptimisticAnnotation(tempId);
        console.warn("[draw:canvas:stroke-save-failed]", {
          reason: result.reason,
          kind: stroke.kind,
          pageKey: stroke.pageKey,
        });
      }
    },
    [
      addOptimisticAnnotation,
      removeOptimisticAnnotation,
      replaceOptimisticAnnotation,
      walkthroughId,
    ],
  );

  const handleEraseAnnotation = useCallback(
    async (annotationId: string) => {
      console.log("[draw:canvas:erase-clicked]", { annotationId });
      // Optimistic tombstone — disappears instantly.
      markAnnotationDeleted(annotationId);
      const result = await deleteAnnotationAction({ annotationId });
      if (result.ok) {
        console.log("[draw:canvas:erase-confirmed]", { annotationId });
      } else {
        // Restore on failure.
        restoreAnnotationDeleted(annotationId);
        console.warn("[draw:canvas:erase-failed]", {
          annotationId,
          reason: result.reason,
        });
      }
    },
    [markAnnotationDeleted, restoreAnnotationDeleted],
  );

  return { handleStrokeFinalized, handleEraseAnnotation };
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
