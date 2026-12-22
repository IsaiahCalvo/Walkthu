"use client";

import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { MIN_STROKE_OPACITY, strokeWithOpacity } from "../suite-opacity";
import { DEFAULT_LAYER_ID } from "@/lib/annotation-layers";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  createAnnotationAction,
  mutateSavedAnnotationsAction,
  throwIfNoAnswer,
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
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import {
  dropPendingMark,
  flushPendingMarkChanges,
  flushPendingMarks,
  hasPendingMarkChangeFor,
  isPendingMarkId,
  keepPendingMark,
  keepPendingMarkChange,
  listPendingMarkChanges,
  listPendingMarks,
} from "./stroke-outbox";

const OFFLINE_MARK_NOTE =
  "No connection. The mark is kept on this device and saves when the connection is back.";
const PENDING_MARK_TIMEOUT_NOTE = "Saving that stroke timed out. Try again.";
const PENDING_CHANGE_TIMEOUT_NOTE = "Saving that stroke change timed out. Try again.";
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
    edited?: AnnotationStroke,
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
  const pendingEditsRef = useRef(new Map<string, AnnotationStroke>());
  const remappedMarksRef = useRef(new Map<string, AnnotationRecord>());
  const replayQueuesRef = useRef(new Map<string, {
    pending: AnnotationStroke | null;
  }>());
  const deletedPendingRef = useRef(new Set<string>());
  const flushRef = useRef<() => void>(() => {});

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

  const queueRemappedEdit = useCallback(async (
    tempId: string,
    real: AnnotationRecord,
    stroke: AnnotationStroke,
  ) => {
    const existing = replayQueuesRef.current.get(real.id);
    if (existing) {
      existing.pending = stroke;
      setAnnotationPatch(real.id, { ...confirmedPatch(real), stroke });
      return;
    }

    const queue: { pending: AnnotationStroke | null } = { pending: stroke };
    replayQueuesRef.current.set(real.id, queue);
    try {
      while (queue.pending) {
        // Release wakes all listeners. Another listener may take the gate first.
        while (gate.isBusy()) {
          const onRelease = gate.onRelease;
          await new Promise<void>((resolve) => {
            if (!onRelease) {
              setTimeout(resolve, 16);
              return;
            }
            const unsubscribe = onRelease(() => {
              unsubscribe();
              resolve();
            });
          });
        }
        const latest = remappedMarksRef.current.get(tempId) ?? real;
        const edit = queue.pending;
        queue.pending = null;
        const outcome = await commitSavedRef.current(
          [{ annotation: latest, stroke: edit }], cryptoRandomUuid(), null, tempId,
        );
        if (outcome === "gate-busy") queue.pending ??= edit;
      }
    } finally {
      replayQueuesRef.current.delete(real.id);
    }
  }, [gate, setAnnotationPatch]);

  const reconcileCreatedMark = useCallback(
    (tempId: string, real: AnnotationRecord, storedEdit?: AnnotationStroke) => {
      remappedMarksRef.current.set(tempId, real);
      const edited = pendingEditsRef.current.get(tempId) ?? storedEdit;
      pendingEditsRef.current.delete(tempId);
      if (edited) {
        replaceOptimisticAnnotation(tempId, real, edited);
        void queueRemappedEdit(tempId, real, edited);
      } else {
        replaceOptimisticAnnotation(tempId, real);
      }
    },
    [queueRemappedEdit, replaceOptimisticAnnotation],
  );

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
      const tempId = `optimistic-${annotationId}`;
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
        const input = {
          annotationId,
          mutationId,
          walkthroughId,
          floorId: stroke.floorId,
          pageIndex: stroke.pageIndex,
          kind: stroke.kind,
          stroke: payload,
        };
        let result: Awaited<ReturnType<typeof createAnnotationAction>> = {
          ok: false,
          reason: "Save failed.",
        };
        let unreachable = false;
        try {
          addOptimisticAnnotation(optimisticRecord);
          const response = await throwIfNoAnswer(createAnnotationAction(input));
          result =
            response && typeof response === "object" && "ok" in response
              ? response
              : { ok: false, reason: "Save failed." };
        } catch (error) {
          unreachable = isOfflineNetworkError(error);
          result = {
            ok: false,
            reason: unreachable
              ? "Connection interrupted."
              : /timed?\s*out|504|gateway/i.test(errorMessage(error))
                ? "Save timed out. Try again."
                : "Save failed.",
          };
        } finally {
          gate.release();
          setMutationBusy(false);
        }

        // Offline (KAL-687): keep the mark on the page and send it when the
        // connection is back. A file kept only on this device never gets here.
        if (
          unreachable &&
          !isDeviceWalkthrough(walkthroughId) &&
          keepPendingMark(walkthroughId, {
            tempId, input,
            record: { ...optimisticRecord, stroke: pendingEditsRef.current.get(tempId) ?? payload },
            editedStroke: pendingEditsRef.current.get(tempId),
          })
        ) {
          retryRef.current = null;
          setMutationError({ message: OFFLINE_MARK_NOTE, retryable: false });
          return false;
        }

        if (result.ok) {
          const real = savedAnnotationToRecord(result.annotation);
          reconcileCreatedMark(tempId, real);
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
        pendingEditsRef.current.delete(tempId);
        removeOptimisticAnnotation(tempId);
        const retryable = !/invalid|unavailable|not found/i.test(result.reason);
        const timedOut = /timed out/i.test(result.reason);
        retryRef.current = retryable ? async () => void (await commit()) : null;
        setMutationError({
          message: timedOut
            ? "Saving that stroke timed out. Try again."
            : retryable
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
      reconcileCreatedMark,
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
      replayTempId?: string,
    ) => {
      if (!requireActiveViewer()) return;
      if (gate.isBusy()) {
        if (replayTempId) return "gate-busy" as const;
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
      if (changes.some((change) => isPendingMarkId(walkthroughId, change.annotation.id))) {
        retryRef.current = null;
        setMutationError({
          message: "This mark is still waiting to be saved. Edit it once the connection is back.",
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

      // Offline (KAL-688): keep the edit on this device, in order, and send it
      // later. The mark takes the revision the server will give it.
      const keepForLater = () => {
        if (isDeviceWalkthrough(walkthroughId)) return false;
        const patches = preparedChanges.map((change) => ({
          annotationId: change.annotation.id,
          stroke: change.stroke,
          revision: (change.annotation.revision ?? 0) + 1,
        }));
        if (!keepPendingMarkChange(walkthroughId, { mutationId, operations, patches })) return false;
        const now = new Date().toISOString();
        for (const patch of patches) {
          if (patch.stroke) {
            const local = { stroke: patch.stroke, revision: patch.revision, updated_at: now };
            const pending = replayQueuesRef.current.get(patch.annotationId)?.pending;
            setAnnotationPatch(patch.annotationId, pending ? { ...local, stroke: pending } : local);
            if (replayTempId) {
              remappedMarksRef.current.set(replayTempId, { ...preparedChanges[0]!.annotation, ...local });
            }
          }
        }
        retryRef.current = null;
        setMutationError({ message: OFFLINE_MARK_NOTE, retryable: false });
        return true;
      };

      const commit = async () => {
        if (!gate.tryAcquire()) return "gate-busy" as const;
        let gateHeld = true;
        const releaseGate = () => {
          if (!gateHeld) return;
          gateHeld = false;
          gate.release();
          setMutationBusy(false);
        };
        setMutationBusy(true);
        setMutationError(null);
        let result: Awaited<ReturnType<typeof mutateSavedAnnotationsAction>> = {
          ok: false,
          reason: "Save failed.",
        };
        let unreachable = false;
        try {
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
          // An earlier edit to one of these marks is still waiting: this one
          // queues behind it so they reach the server in order.
          if (preparedChanges.some((change) => hasPendingMarkChangeFor(walkthroughId, change.annotation.id))) {
            if (keepForLater()) {
              releaseGate();
              flushRef.current();
              return;
            }
          }

          const response = await throwIfNoAnswer(
            mutateSavedAnnotationsAction({ walkthroughId, mutationId, operations }),
          );
          result =
            response && typeof response === "object" && "ok" in response
              ? response
              : { ok: false, reason: "Save failed." };
        } catch (error) {
          unreachable = isOfflineNetworkError(error);
          result = {
            ok: false,
            reason: unreachable
              ? "Connection interrupted."
              : /timed?\s*out|504|gateway/i.test(errorMessage(error))
                ? "Save timed out. Try again."
                : "Save failed.",
          };
        } finally {
          releaseGate();
        }
        if (unreachable && keepForLater()) return;

        if (
          result.ok &&
          Array.isArray(result.annotations) &&
          result.annotations.length === preparedChanges.length
        ) {
          for (let index = 0; index < preparedChanges.length; index += 1) {
            const change = preparedChanges[index]!;
            const authoritative = result.annotations[index]!;
            if (change.stroke && authoritative.stroke) {
              const confirmed = {
                stroke: authoritative.stroke,
                revision: authoritative.revision,
                updated_at: authoritative.updatedAt,
              };
              const pending = replayQueuesRef.current.get(change.annotation.id)?.pending;
              setAnnotationPatch(change.annotation.id, pending ? { ...confirmed, stroke: pending } : confirmed);
              if (replayTempId) {
                remappedMarksRef.current.set(replayTempId, { ...change.annotation, ...confirmed });
              }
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
              {
                ...confirmedPatch(change.annotation),
                stroke: replayQueuesRef.current.get(change.annotation.id)?.pending ?? change.annotation.stroke,
              },
            );
          } else {
            restoreAnnotationDeleted(change.annotation.id);
          }
        }
        const reason = !result.ok ? result.reason : "Save failed.";
        const stale = /changed|refresh/i.test(reason);
        const timedOut = /timed out/i.test(reason);
        retryRef.current = stale ? null : async () => { await commit(); };
        setMutationError({
          message: stale
            ? "That stroke changed elsewhere. The previous version was restored; reload before editing it."
            : timedOut
              ? "Saving that stroke change timed out. The previous version was restored. Try again."
              : "Couldn’t save that stroke change. The previous version was restored. Try again.",
          retryable: !stale,
        });
        console.warn("[draw:canvas:mutation-failed]", {
          mutationId,
          reason,
          annotationIds: preparedChanges.map((change) => change.annotation.id),
        });
      };

      return commit();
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

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener("walkthrough.stroke.opacity.commit", ({ detail }) => {
      const { channel, value, annotations } = detail;
      if (detail.walkthroughId !== walkthroughId || !Number.isFinite(value) ||
        value < (channel === "opacity" ? MIN_STROKE_OPACITY : 0) || value > 1) return;
      const changes = annotations.flatMap((annotation) => {
        const stroke = strokeWithOpacity(annotation.stroke, channel, value);
        return stroke === annotation.stroke ? [] : [{ annotation, stroke }];
      });
      if (changes.length) void commitSavedStrokeMutation(changes, cryptoRandomUuid());
    });
  }, [commitSavedStrokeMutation, ownsActiveViewer, walkthroughId]);

  /** Marks drawn offline and not saved yet are simply taken off this device. */
  const dropUnsavedMarks = useCallback(
    (annotations: AnnotationRecord[]) => {
      const saved: AnnotationRecord[] = [];
      for (const annotation of annotations) {
        if (isPendingMarkId(walkthroughId, annotation.id)) {
          dropPendingMark(walkthroughId, annotation.id);
          deletedPendingRef.current.add(annotation.id);
          removeOptimisticAnnotation(annotation.id);
        } else {
          saved.push(annotation);
        }
      }
      return saved;
    },
    [removeOptimisticAnnotation, walkthroughId],
  );

  const handleEraseAnnotation = useCallback(
    async (annotation: AnnotationRecord) => {
      if (dropUnsavedMarks([annotation]).length === 0) return;
      await commitSavedStrokeMutation(
        [{ annotation, stroke: null }],
        cryptoRandomUuid(),
      );
    },
    [commitSavedStrokeMutation, dropUnsavedMarks],
  );

  const handleDeleteAnnotations = useCallback(
    async (annotations: AnnotationRecord[], historyGroupId: string | null) => {
      const saved = dropUnsavedMarks(annotations);
      if (saved.length === 0) return;
      await commitSavedStrokeMutation(
        saved.map((annotation) => ({ annotation, stroke: null })),
        cryptoRandomUuid(),
        historyGroupId,
      );
    },
    [commitSavedStrokeMutation, dropUnsavedMarks],
  );

  const handleStrokeUpdated = useCallback(
    async (annotation: AnnotationRecord, stroke: AnnotationStroke) => {
      if (annotation.id.startsWith("optimistic-")) {
        if (!requireActiveViewer() || !lockedChangeAllowed(annotation.stroke, stroke)) return;
        const geometry = canonicalGeometry(stroke);
        if (!geometry) return;
        stroke = { ...stroke, geometry };
        const real = remappedMarksRef.current.get(annotation.id);
        if (!real) {
          pendingEditsRef.current.set(annotation.id, stroke);
          const record = { ...annotation, stroke };
          addOptimisticAnnotation(record);
          const pending = listPendingMarks(walkthroughId).find((mark) => mark.tempId === annotation.id);
          if (pending) keepPendingMark(walkthroughId, { ...pending, record, editedStroke: stroke });
          return;
        }
        await queueRemappedEdit(annotation.id, real, stroke);
        return;
      }
      const queue = replayQueuesRef.current.get(annotation.id);
      if (queue) {
        if (!requireActiveViewer() || !lockedChangeAllowed(annotation.stroke, stroke)) return;
        const geometry = canonicalGeometry(stroke);
        if (!geometry) return;
        queue.pending = { ...stroke, geometry };
        setAnnotationPatch(annotation.id, { ...confirmedPatch(annotation), stroke: queue.pending });
        return;
      }
      await commitSavedStrokeMutation([{ annotation, stroke }], cryptoRandomUuid());
    },
    [addOptimisticAnnotation, commitSavedStrokeMutation, queueRemappedEdit, requireActiveViewer, setAnnotationPatch, walkthroughId],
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

  // Shows marks drawn offline again after a reload, and sends them when the
  // walkthrough opens and whenever the connection comes back (KAL-687).
  const commitSavedRef = useRef(commitSavedStrokeMutation);
  useEffect(() => {
    commitSavedRef.current = commitSavedStrokeMutation;
  }, [commitSavedStrokeMutation]);
  useEffect(() => {
    if (!ownsActiveViewer || isDeviceWalkthrough(walkthroughId)) return;
    for (const mark of listPendingMarks(walkthroughId)) {
      addOptimisticAnnotation(mark.record);
      if (mark.editedStroke) pendingEditsRef.current.set(mark.tempId, mark.editedStroke);
    }
    const reopenedAt = new Date().toISOString();
    for (const change of listPendingMarkChanges(walkthroughId)) {
      for (const patch of change.patches) {
        if (patch.stroke) {
          setAnnotationPatch(patch.annotationId, { stroke: patch.stroke, revision: patch.revision, updated_at: reopenedAt });
        } else {
          markAnnotationDeleted(patch.annotationId);
        }
      }
    }
    let cancelled = false;
    // A retry nobody asked for doesn't repeat "timed out, try again".
    let quiet = false;
    const retryPendingFlush = async () => {
      if (cancelled) return;
      quiet = false;
      setMutationError(null);
      await flush();
    };
    const flushChanges = () =>
      flushPendingMarkChanges(walkthroughId, {
        mutate: (input) => throwIfNoAnswer(mutateSavedAnnotationsAction(input)),
        onSaved: (change, rows) => {
          if (cancelled) return;
          change.patches.forEach((patch, index) => {
            const row = rows[index];
            if (patch.stroke && row?.stroke) {
              setAnnotationPatch(patch.annotationId, {
                stroke: row.stroke as AnnotationRecord["stroke"],
                revision: row.revision,
                updated_at: row.updatedAt,
              });
            }
          });
        },
        onRetryableFailure: (change, reason) => {
          console.warn("[draw:canvas:pending-change-timed-out]", { mutationId: change.mutationId, reason });
          if (cancelled) return;
          if (quiet) return;
          retryRef.current = retryPendingFlush;
          setMutationError({
            message: PENDING_CHANGE_TIMEOUT_NOTE,
            retryable: true,
          });
        },
        onRefused: (change, reason) => {
          console.warn("[draw:canvas:pending-change-refused]", { mutationId: change.mutationId, reason });
          if (cancelled) return;
          retryRef.current = null;
          setMutationError({
            message: "A mark edit made with no connection couldn’t be saved because the mark changed elsewhere. Reload to see the saved version.",
            retryable: false,
          });
        },
      });
    const flush = (): Promise<void> => {
      let markTimedOut = false;
      return flushPendingMarks(walkthroughId, {
        create: (input) => throwIfNoAnswer(createAnnotationAction(input)),
        onSaved: (mark, saved) => {
          if (cancelled) return;
          const real = savedAnnotationToRecord(saved);
          if (deletedPendingRef.current.delete(mark.tempId)) {
            // Deleted here while it was on its way up: delete the saved copy.
            void commitSavedRef.current([{ annotation: real, stroke: null }], cryptoRandomUuid());
            return;
          }
          reconcileCreatedMark(mark.tempId, real, mark.editedStroke);
        },
        onRetryableFailure: (mark, reason) => {
          markTimedOut = true;
          console.warn("[draw:canvas:pending-mark-timed-out]", { tempId: mark.tempId, reason });
          if (cancelled) return;
          if (quiet) return;
          retryRef.current = retryPendingFlush;
          setMutationError({
            message: PENDING_MARK_TIMEOUT_NOTE,
            retryable: true,
          });
        },
        onRefused: (mark, reason) => {
          console.warn("[draw:canvas:pending-mark-refused]", { tempId: mark.tempId, reason });
          if (!cancelled) {
            pendingEditsRef.current.delete(mark.tempId);
            removeOptimisticAnnotation(mark.tempId);
          }
        },
      })
        .then(async (sent) => {
          if (cancelled || markTimedOut || listPendingMarks(walkthroughId).length > 0) return;
          const changed = await flushChanges();
          if (cancelled || sent + changed === 0) return;
          if (listPendingMarks(walkthroughId).length > 0 || listPendingMarkChanges(walkthroughId).length > 0) return;
          if (retryRef.current === retryPendingFlush) retryRef.current = null;
          setMutationError((current) =>
            current?.message === OFFLINE_MARK_NOTE ||
            current?.message === PENDING_MARK_TIMEOUT_NOTE ||
            current?.message === PENDING_CHANGE_TIMEOUT_NOTE
              ? null
              : current,
          );
        })
        .catch(() => undefined);
    };
    const triggerFlush = () => {
      quiet = false;
      void flush();
    };
    flushRef.current = triggerFlush;
    triggerFlush();
    window.addEventListener("online", triggerFlush);
    const stopRetry = retryWhileOnline(() => {
      if (listPendingMarks(walkthroughId).length + listPendingMarkChanges(walkthroughId).length === 0) return;
      quiet = true;
      void flush();
    });
    return () => {
      cancelled = true;
      flushRef.current = () => {};
      window.removeEventListener("online", triggerFlush);
      stopRetry();
    };
  }, [
    addOptimisticAnnotation,
    markAnnotationDeleted,
    setAnnotationPatch,
    ownsActiveViewer,
    removeOptimisticAnnotation,
    reconcileCreatedMark,
    walkthroughId,
  ]);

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

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "");
  }
  return typeof error === "string" ? error : "";
}

function isOfflineNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (error instanceof TypeError) return true;
  // The app's own server call never got an answer from the app.
  if (error instanceof ServerActionError && error.isTransportError) return true;
  return /failed to fetch|networkerror|network error|load failed|fetch failed|internet disconnected|err_internet_disconnected|err_network/i.test(
    errorMessage(error),
  );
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
