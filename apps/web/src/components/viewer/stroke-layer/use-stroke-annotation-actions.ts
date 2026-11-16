"use client";

import { DEFAULT_LAYER_ID } from "@/lib/annotation-layers";
import { useCallback, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  createAnnotationAction,
  mutateSavedAnnotationsAction,
} from "@/lib/device-walkthrough/annotation-saves";
import {
  isValidAnnotationRevision,
  lockedChangeAllowed,
  type AnnotationMutationOperation,
  type AnnotationMutationRow,
} from "@/lib/annotation-mutation";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import type { StrokeStyleState } from "./stroke-style-store";
import {
  optimisticAnnotationRecord,
  savedAnnotationToRecord,
  strokePayloadForLiveStroke,
  type LiveStroke,
  type OptimisticAnnotationPatch,
} from "./stroke-layer-model";
import { canonicalGeometry } from "./geometry-eraser";
import {
  useAnnotationMutationGate,
  type AnnotationMutationGate,
} from "./use-annotation-mutation-gate";

export type SavedStrokeMutation = {
  annotation: AnnotationRecord;
  stroke: AnnotationStroke | null;
};

/**
 * A new mark goes on the active layer, a pasted one too. The default layer
 * is stored as no layerId, so marks read the same with layers off.
 */
export function withLayer(payload: AnnotationStroke, layerId: string | null): AnnotationStroke {
  if (layerId === null) return payload;
  const { layerId: _previous, ...rest } = payload;
  return layerId === DEFAULT_LAYER_ID ? rest : { ...rest, layerId };
}

export function useStrokeAnnotationActions({
  walkthroughId,
  addOptimisticAnnotation,
  replaceOptimisticAnnotation,
  removeOptimisticAnnotation,
  markAnnotationDeleted,
  restoreAnnotationDeleted,
  setAnnotationPatch,
  strokeStyles,
  mutationGate,
  onCreateConfirmed,
  onSavedMutationConfirmed,
  newMarkLayerIdRef,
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
  setAnnotationPatch: (
    annotationId: string,
    patch: OptimisticAnnotationPatch,
  ) => void;
  strokeStyles?: StrokeStyleState;
  mutationGate?: AnnotationMutationGate;
  onCreateConfirmed?: (
    annotation: AnnotationRecord,
    meta?: { historyGroupId?: string | null },
  ) => void;
  onSavedMutationConfirmed?: (
    changes: SavedStrokeMutation[],
    rows: AnnotationMutationRow[],
    meta?: { historyGroupId?: string | null },
  ) => void;
  /** Layers (Nightly): the layer new marks go on; null leaves marks unlayered. */
  newMarkLayerIdRef?: { readonly current: string | null };
}) {
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [mutationError, setMutationError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const localMutationGate = useAnnotationMutationGate();
  const gate = mutationGate ?? localMutationGate;
  const [mutationBusy, setMutationBusy] = useState(false);

  const requireActiveViewer = useCallback(() => {
    if (ownsActiveViewer) return true;
    retryRef.current = null;
    setMutationError({
      message:
        "This is not the active viewer. Activate it before changing a saved stroke.",
      retryable: false,
    });
    return false;
  }, [ownsActiveViewer]);

  const handleStrokeFinalized = useCallback(
    /**
     * Saves a new mark; resolves true once it is saved. Marks made together
     * (a paste of several) share a history group, so one undo takes them all.
     */
    async (
      stroke: LiveStroke,
      options?: { historyGroupId?: string | null },
    ): Promise<boolean> => {
      if (!requireActiveViewer()) return false;
      const payload = withLayer(
        strokePayloadForLiveStroke(stroke, strokeStyles?.[stroke.kind]),
        newMarkLayerIdRef?.current ?? null,
      );
      const annotationId = cryptoRandomUuid();
      const mutationId = cryptoRandomUuid();
      const tempId = `optimistic-${cryptoRandomUuid()}`;
      const optimisticRecord = optimisticAnnotationRecord({
        id: tempId,
        walkthroughId,
        stroke,
        payload,
        updatedAt: new Date().toISOString(),
      });
      console.log("[draw:canvas:stroke-end]", {
        kind: stroke.kind,
        pointCount: stroke.points.length,
        pageKey: stroke.pageKey,
        tempId,
      });

      const commit = async (): Promise<boolean> => {
        if (!gate.tryAcquire()) {
          setMutationError({
            message: "Another annotation change is still saving. Try again.",
            retryable: false,
          });
          return false;
        }
        setMutationBusy(true);
        setMutationError(null);
        addOptimisticAnnotation(optimisticRecord);
        let result: Awaited<ReturnType<typeof createAnnotationAction>>;
        try {
          result = await createAnnotationAction({
            annotationId,
            mutationId,
            walkthroughId,
            floorId: stroke.floorId,
            pageIndex: stroke.pageIndex,
            kind: stroke.kind,
            stroke: payload,
          });
        } catch {
          result = { ok: false, reason: "Connection interrupted." };
        }
        gate.release();
        setMutationBusy(false);

        if (result.ok) {
          const real = savedAnnotationToRecord(result.annotation);
          replaceOptimisticAnnotation(tempId, real);
          retryRef.current = null;
          onCreateConfirmed?.(real, { historyGroupId: options?.historyGroupId ?? null });
          console.log("[draw:canvas:stroke-saved]", {
            annotationId: real.id,
            kind: real.kind,
            pageKey: stroke.pageKey,
            revision: real.revision,
          });
          return true;
        }
        removeOptimisticAnnotation(tempId);
        const retryable = !/invalid|unavailable|not found/i.test(result.reason);
        retryRef.current = retryable ? async () => void (await commit()) : null;
        setMutationError({
          message: retryable
            ? "Couldn’t save that stroke. Try again."
            : "That stroke could not be saved safely.",
          retryable,
        });
        console.warn("[draw:canvas:stroke-save-failed]", {
          reason: result.reason,
          kind: stroke.kind,
          pageKey: stroke.pageKey,
        });
        return false;
      };
      return commit();
    },
    [
      addOptimisticAnnotation,
      removeOptimisticAnnotation,
      replaceOptimisticAnnotation,
      requireActiveViewer,
      strokeStyles,
      walkthroughId,
      gate,
      onCreateConfirmed,
      newMarkLayerIdRef,
    ],
  );

  const commitSavedStrokeMutation = useCallback(
    async (
      changes: SavedStrokeMutation[],
      mutationId: string,
      historyGroupId: string | null = null,
    ) => {
      if (!requireActiveViewer()) return;
      if (gate.isBusy()) {
        retryRef.current = null;
        setMutationError({
          message:
            "Another saved-stroke change is still saving. Wait for it to finish.",
          retryable: false,
        });
        return;
      }
      // Locked marks keep still: they can only be unlocked or reordered.
      const allowed = changes.filter((change) =>
        lockedChangeAllowed(change.annotation.stroke, change.stroke),
      );
      if (allowed.length === 0) {
        retryRef.current = null;
        setMutationError({ message: "That annotation is locked. Unlock it first.", retryable: false });
        return;
      }
      changes = allowed;
      const preparedChanges: SavedStrokeMutation[] = [];
      const operations: AnnotationMutationOperation[] = [];
      for (const change of changes) {
        const revision = change.annotation.revision;
        if (!isValidAnnotationRevision(revision)) {
          retryRef.current = null;
          setMutationError({
            message: "This stroke needs to reload before it can be changed.",
            retryable: false,
          });
          return;
        }
        const geometry = change.stroke
          ? canonicalGeometry(change.stroke)
          : null;
        if (change.stroke && !geometry) {
          retryRef.current = null;
          setMutationError({
            message: "That stroke geometry can’t be saved safely.",
            retryable: false,
          });
          return;
        }
        const stroke =
          change.stroke && geometry ? { ...change.stroke, geometry } : null;
        preparedChanges.push({ annotation: change.annotation, stroke });
        operations.push(
          stroke
            ? {
                type: "update",
                annotationId: change.annotation.id,
                expectedRevision: revision,
                stroke,
              }
            : {
                type: "delete",
                annotationId: change.annotation.id,
                expectedRevision: revision,
              },
        );
      }
      if (operations.length === 0) return;

      const commit = async () => {
        if (!gate.tryAcquire()) return;
        setMutationBusy(true);
        setMutationError(null);
        for (const change of preparedChanges) {
          if (change.stroke) {
            setAnnotationPatch(change.annotation.id, {
              stroke: change.stroke,
              revision: change.annotation.revision,
              updated_at: change.annotation.updated_at,
            });
          } else {
            markAnnotationDeleted(change.annotation.id);
          }
        }

        let result: Awaited<ReturnType<typeof mutateSavedAnnotationsAction>>;
        try {
          result = await mutateSavedAnnotationsAction({
            walkthroughId,
            mutationId,
            operations,
          });
        } catch {
          result = { ok: false, reason: "Connection interrupted." };
        }
        gate.release();
        setMutationBusy(false);

        if (result.ok) {
          for (let index = 0; index < preparedChanges.length; index += 1) {
            const change = preparedChanges[index]!;
            const authoritative = result.annotations[index]!;
            if (change.stroke && authoritative.stroke) {
              setAnnotationPatch(change.annotation.id, {
                stroke: authoritative.stroke,
                revision: authoritative.revision,
                updated_at: authoritative.updatedAt,
              });
            }
          }
          retryRef.current = null;
          setMutationError(null);
          onSavedMutationConfirmed?.(preparedChanges, result.annotations, {
            historyGroupId,
          });
          return;
        }

        for (const change of preparedChanges) {
          if (change.stroke) {
            setAnnotationPatch(
              change.annotation.id,
              confirmedPatch(change.annotation),
            );
          } else {
            restoreAnnotationDeleted(change.annotation.id);
          }
        }
        const stale = /changed|refresh/i.test(result.reason);
        retryRef.current = stale ? null : commit;
        setMutationError({
          message: stale
            ? "That stroke changed elsewhere. The previous version was restored; reload before editing it."
            : "Couldn’t save that stroke change. The previous version was restored. Try again.",
          retryable: !stale,
        });
        console.warn("[draw:canvas:mutation-failed]", {
          mutationId,
          reason: result.reason,
          annotationIds: preparedChanges.map((change) => change.annotation.id),
        });
      };

      await commit();
    },
    [
      markAnnotationDeleted,
      gate,
      onSavedMutationConfirmed,
      requireActiveViewer,
      restoreAnnotationDeleted,
      setAnnotationPatch,
      walkthroughId,
    ],
  );

  const handleEraseAnnotation = useCallback(
    async (annotation: AnnotationRecord) => {
      await commitSavedStrokeMutation(
        [{ annotation, stroke: null }],
        cryptoRandomUuid(),
      );
    },
    [commitSavedStrokeMutation],
  );

  const handleDeleteAnnotations = useCallback(
    async (annotations: AnnotationRecord[], historyGroupId: string | null) => {
      if (annotations.length === 0) return;
      await commitSavedStrokeMutation(
        annotations.map((annotation) => ({ annotation, stroke: null })),
        cryptoRandomUuid(),
        historyGroupId,
      );
    },
    [commitSavedStrokeMutation],
  );

  const handleStrokeUpdated = useCallback(
    async (annotation: AnnotationRecord, stroke: AnnotationStroke) => {
      await commitSavedStrokeMutation(
        [{ annotation, stroke }],
        cryptoRandomUuid(),
      );
    },
    [commitSavedStrokeMutation],
  );

  const handlePartialErase = useCallback(
    async (changes: SavedStrokeMutation[]) => {
      await commitSavedStrokeMutation(changes, cryptoRandomUuid());
    },
    [commitSavedStrokeMutation],
  );

  const retryMutation = useCallback(async () => {
    if (!requireActiveViewer()) return;
    await retryRef.current?.();
  }, [requireActiveViewer]);

  const reportPartialEraseRejected = useCallback(() => {
    retryRef.current = null;
    setMutationError({
      message: "That erase is too complex to save safely. Stroke unchanged.",
      retryable: false,
    });
  }, []);

  const dismissMutationError = useCallback(() => {
    retryRef.current = null;
    setMutationError(null);
  }, []);

  return {
    handleStrokeFinalized,
    handleEraseAnnotation,
    handleDeleteAnnotations,
    handleStrokeUpdated,
    handlePartialErase,
    reportPartialEraseRejected,
    mutationError,
    retryMutation,
    dismissMutationError,
    discardMutationRetry: dismissMutationError,
    mutationBusy,
  };
}

function confirmedPatch(
  annotation: AnnotationRecord,
): OptimisticAnnotationPatch {
  return {
    stroke: annotation.stroke,
    revision: annotation.revision,
    updated_at: annotation.updated_at,
  };
}

function cryptoRandomUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}
