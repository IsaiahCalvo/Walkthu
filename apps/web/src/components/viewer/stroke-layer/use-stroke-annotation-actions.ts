"use client";

import { useCallback, useRef, useState } from "react";
import {createAnnotationAction, mutateSavedAnnotationsAction} from "@/components/viewer/drawing-actions";
import {type AnnotationStroke} from "@/app/actions/annotation-actions";
import {
  isValidAnnotationRevision,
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
  onCopiesConfirmed,
  getNextOrder,
  onSavedMutationConfirmed,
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
  onCreateConfirmed?: (annotation: AnnotationRecord) => void;
  onCopiesConfirmed?: (annotations: AnnotationRecord[]) => void;
  getNextOrder?: (pageKey: string) => number;
  onSavedMutationConfirmed?: (
    changes: SavedStrokeMutation[],
    rows: AnnotationMutationRow[],
  ) => void;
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
  const createQueueRef = useRef<Promise<void>>(Promise.resolve());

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
    async (stroke: LiveStroke) => {
      if (!requireActiveViewer()) return;
      const payload = { ...strokePayloadForLiveStroke(stroke, strokeStyles?.[stroke.kind]), ...(getNextOrder ? {order: getNextOrder(stroke.pageKey)} : {}) };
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

      const commit = async () => {
        // Undo may still be saving. Keep the new ink on screen and write it
        // after replay so its history follows the confirmed Undo revision.
        while (gate.isBusy() && gate.whenIdle) await gate.whenIdle();
        if (!gate.tryAcquire()) {
          removeOptimisticAnnotation(tempId);
          setMutationError({
            message: "Another annotation change is still saving. Try again.",
            retryable: false,
          });
          return;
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
          onCreateConfirmed?.(real);
          console.log("[draw:canvas:stroke-saved]", {
            annotationId: real.id,
            kind: real.kind,
            pageKey: stroke.pageKey,
            revision: real.revision,
          });
          return;
        }
        removeOptimisticAnnotation(tempId);
        const retryable = !/invalid|unavailable|not found/i.test(result.reason);
        retryRef.current = retryable ? commit : null;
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
      };
      // Show each completed stroke immediately while earlier strokes save.
      // Serial writes preserve revision/history ordering without blocking ink.
      addOptimisticAnnotation(optimisticRecord);
      const queued = createQueueRef.current.then(commit, commit);
      createQueueRef.current = queued;
      await queued;
    },
    [
      addOptimisticAnnotation,
      removeOptimisticAnnotation,
      replaceOptimisticAnnotation,
      requireActiveViewer,
      strokeStyles,
      getNextOrder,
      walkthroughId,
      gate,
      onCreateConfirmed,
    ],
  );

  const commitSavedStrokeMutation = useCallback(
    async (changes: SavedStrokeMutation[], mutationId: string) => {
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
          onSavedMutationConfirmed?.(preparedChanges, result.annotations);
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

  const createCopies = useCallback(async (copies: Array<{floorId: string; pageIndex: number; kind: "pen" | "highlighter"; stroke: AnnotationStroke}>) => {
    if (!requireActiveViewer() || !copies.length || copies.length > 50 || !gate.tryAcquire()) return null;
    const prepared = copies.map(copy => ({...copy, id: cryptoRandomUuid()}));
    const timestamp = new Date().toISOString();
    const records: AnnotationRecord[] = prepared.map(copy => ({id: copy.id, walkthrough_id: walkthroughId, floor_id: copy.floorId, pageIndex: copy.pageIndex, kind: copy.kind, stroke: copy.stroke, revision: 1, updated_at: timestamp}));
    setMutationBusy(true);setMutationError(null);
    records.forEach(addOptimisticAnnotation);
    try {
      const result = await mutateSavedAnnotationsAction({walkthroughId,mutationId:cryptoRandomUuid(),operations:prepared.map(copy => ({type:"create",annotationId:copy.id,floorId:copy.floorId,pageIndex:copy.pageIndex,kind:copy.kind,stroke:copy.stroke}))});
      if (!result.ok) throw new Error(result.reason);
      const confirmed = records.map((record,index) => ({...record,stroke:result.annotations[index]!.stroke ?? record.stroke,revision:result.annotations[index]!.revision,updated_at:result.annotations[index]!.updatedAt}));
      confirmed.forEach(record=>replaceOptimisticAnnotation(record.id,record));
      gate.release();setMutationBusy(false);onCopiesConfirmed?.(confirmed);return confirmed;
    } catch {
      records.forEach(record=>removeOptimisticAnnotation(record.id));
      setMutationError({message:"Couldn’t paste those annotations. Try again.",retryable:false});return null;
    } finally {gate.release();setMutationBusy(false);}
  },[walkthroughId,requireActiveViewer,gate,addOptimisticAnnotation,replaceOptimisticAnnotation,removeOptimisticAnnotation,onCopiesConfirmed]);

  const handleEraseAnnotation = useCallback(
    async (annotation: AnnotationRecord) => {
      await commitSavedStrokeMutation(
        [{ annotation, stroke: null }],
        cryptoRandomUuid(),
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
    createCopies,
    commitSavedStrokeMutation,
    handleEraseAnnotation,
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
