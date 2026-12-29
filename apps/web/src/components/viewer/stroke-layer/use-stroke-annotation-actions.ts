"use client";

import { askAccessNow } from "@/lib/use-access-watch";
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
import { createMarkSaveBatch, type MarkSaveBatch } from "./mark-save-batch";
import { addSaveSize, fitsOneSave, markSaveSize, type SaveSize } from "./save-size";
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
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { noteMarksShown } from "@/lib/desktop/marks-shown";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { beginSaveInFlight, endSaveInFlight } from "@/lib/saves-in-flight";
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
  type PendingMark,
} from "./stroke-outbox";

const OFFLINE_MARK_NOTE =
  "No connection. The mark is kept on this device and saves when the connection is back.";
const PENDING_MARK_TIMEOUT_NOTE = "Saving that annotation timed out. Try again.";
const PENDING_CHANGE_TIMEOUT_NOTE = "Saving that annotation change timed out. Try again.";
import {
  useAnnotationMutationGate,
  type AnnotationMutationGate,
} from "./use-annotation-mutation-gate";

export type SavedStrokeMutation = {
  annotation: AnnotationRecord;
  stroke: AnnotationStroke | null;
};

/** Splits a change to many marks into saves the server takes in one go, the Undo of each too. */
export function saveBatches(changes: SavedStrokeMutation[]): SavedStrokeMutation[][] {
  const batches: SavedStrokeMutation[][] = [];
  let size: SaveSize | null = null;
  for (const change of changes) {
    const own = markSaveSize(change.stroke, change.annotation.stroke as AnnotationStroke | null);
    const together: SaveSize = size ? addSaveSize(size, own) : own;
    if (size && fitsOneSave(together)) {
      batches.at(-1)!.push(change);
      size = together;
    } else {
      batches.push([change]);
      size = own;
    }
  }
  return batches;
}

/**
 * A new mark goes on the active layer, a pasted one too. The default layer
 * is stored as no layerId, so marks read the same with layers off.
 */
export function withLayer(payload: AnnotationStroke, layerId: string | null): AnnotationStroke {
  if (layerId === null) return payload;
  const { layerId: _previous, ...rest } = payload;
  return layerId === DEFAULT_LAYER_ID ? rest : { ...rest, layerId };
}

/** For marks made in one go: pass the same one with each of them. */
export const newMarkSaveBatch = () =>
  createMarkSaveBatch({
    saveOne: (input) => throwIfNoAnswer(createAnnotationAction(input)),
    saveMany: (input) => throwIfNoAnswer(mutateSavedAnnotationsAction(input)),
  });

/** The server's words when this person can't change the walk (any more). */
const NO_LONGER_ALLOWED = /unavailable|locked/i;
const NOT_ALLOWED_NOTE = "That wasn’t saved, because you can’t edit this document any more.";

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
  // Saves run one at a time, in the order they were made. A mark or an edit
  // made while another one saves shows at once and waits its turn here.
  const openSavesRef = useRef(0);
  const beginSave = useCallback(() => {
    openSavesRef.current += 1;
    beginSaveInFlight(walkthroughId);
    setMutationBusy(true);
  }, [walkthroughId]);
  const endSave = useCallback(() => {
    openSavesRef.current -= 1;
    endSaveInFlight(walkthroughId);
    if (openSavesRef.current === 0) setMutationBusy(false);
  }, [walkthroughId]);
  // Edits in line, oldest first, per mark: what to show while they wait.
  const queuedEditsRef = useRef(
    new Map<string, Array<{ mutationId: string; stroke: AnnotationStroke | null }>>(),
  );
  const newestQueuedEdit = useCallback(
    (annotationId: string) => queuedEditsRef.current.get(annotationId)?.at(-1),
    [],
  );
  // Revisions this viewer's own changes have moved on ("id:old" to new), so an
  // edit that waited is not taken for one that lost to somebody else's.
  const ownRevisionsRef = useRef(new Map<string, number>());
  const noteOwnRevisions = useCallback(
    (rows: ReadonlyArray<{ id: string; revision: number }>) => {
      for (const row of rows) {
        ownRevisionsRef.current.set(`${row.id}:${row.revision - 1}`, row.revision);
      }
    },
    [],
  );
  const isOwnRevision = useCallback(
    (annotationId: string, revision: number) => ownRevisionsRef.current.has(`${annotationId}:${revision - 1}`),
    [],
  );
  // New marks the server has not answered for yet.
  const unsavedMarksRef = useRef(new Map<string, PendingMark>());
  const shelvedMarksRef = useRef(new Set<string>());
  // Saves that failed and wait for Retry, in the order they were made. `ids`
  // are the saved marks an edit was for; a new mark has none yet.
  const failedSavesRef = useRef<Array<{ ids: string[]; commit: () => Promise<unknown> }>>([]);
  /** Several saves can fail while one message shows: Retry sends them all. */
  const keepForRetry = useCallback((ids: string[], commit: () => Promise<unknown>) => {
    failedSavesRef.current.push({ ids, commit });
    retryRef.current = async () => {
      const failed = failedSavesRef.current.splice(0);
      await Promise.all(failed.map((save) => save.commit()));
    };
  }, []);
  /** A save went well: its message goes, unless another still waits for Retry. */
  const clearSaveError = useCallback(() => {
    if (failedSavesRef.current.length > 0) return;
    retryRef.current = null;
    setMutationError(null);
  }, []);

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
        await commitSavedRef.current(
          () => {
            const latest = remappedMarksRef.current.get(tempId) ?? real;
            const edit = queue.pending;
            queue.pending = null;
            return edit ? [{ annotation: latest, stroke: edit }] : [];
          },
          cryptoRandomUuid(), null, tempId,
        );
      }
    } finally {
      replayQueuesRef.current.delete(real.id);
    }
  }, [setAnnotationPatch]);

  const reconcileCreatedMark = useCallback(
    (tempId: string, real: AnnotationRecord, storedEdit?: AnnotationStroke) => {
      remappedMarksRef.current.set(tempId, real);
      const edited = pendingEditsRef.current.get(tempId) ?? storedEdit;
      pendingEditsRef.current.delete(tempId);
      // An edit or delete already in line holds the whole newer mark: keep
      // showing that one, and let its own turn save it.
      const inLine = queuedEditsRef.current.get(tempId);
      if (inLine?.length) {
        queuedEditsRef.current.delete(tempId);
        queuedEditsRef.current.set(real.id, inLine);
        const newest = inLine.at(-1)!.stroke;
        if (newest) replaceOptimisticAnnotation(tempId, real, newest);
        else {
          markAnnotationDeleted(real.id);
          replaceOptimisticAnnotation(tempId, real);
        }
        return;
      }
      if (edited) {
        replaceOptimisticAnnotation(tempId, real, edited);
        void queueRemappedEdit(tempId, real, edited);
      } else {
        replaceOptimisticAnnotation(tempId, real);
      }
    },
    [markAnnotationDeleted, queueRemappedEdit, replaceOptimisticAnnotation],
  );

  const handleStrokeFinalized = useCallback(
    /**
     * Saves a new mark; resolves true once it is saved. Marks made together
     * (a paste of several) share a history group, so one undo takes them all.
     */
    async (
      stroke: LiveStroke,
      options?: {
        historyGroupId?: string | null;
        /** Saves this mark along with the others made in the same go. */
        batch?: MarkSaveBatch;
        /** Told the mark's id as soon as it is on the page, before it is saved. */
        onShown?: (tempId: string) => void;
      },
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
        const input = {
          annotationId,
          mutationId,
          walkthroughId,
          floorId: stroke.floorId,
          pageIndex: stroke.pageIndex,
          kind: stroke.kind,
          stroke: payload,
        };
        addOptimisticAnnotation(optimisticRecord);
        unsavedMarksRef.current.set(tempId, { tempId, input, record: optimisticRecord });
        options?.batch?.add(input);
        beginSave();
        const turn = gate.takeTurn();
        if (turn) await turn;
        if (failedSavesRef.current.length === 0) setMutationError(null);
        let result: Awaited<ReturnType<typeof createAnnotationAction>> = {
          ok: false,
          reason: "Save failed.",
        };
        let unreachable = false;
        try {
          const response = await (options?.batch
            ? options.batch.send(input)
            : throwIfNoAnswer(createAnnotationAction(input)));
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
          endSave();
          // Taken off this device again if the page was put away meanwhile
          // and came back: this answer settles it.
          unsavedMarksRef.current.delete(tempId);
          if (shelvedMarksRef.current.delete(tempId)) dropPendingMark(walkthroughId, tempId);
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
          if (failedSavesRef.current.length === 0) retryRef.current = null;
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
        const refused = NO_LONGER_ALLOWED.test(result.reason);
        if (refused) askAccessNow();
        const timedOut = /timed out/i.test(result.reason);
        if (retryable) {
          keepForRetry([], commit);
        } else {
          retryRef.current = null;
        }
        setMutationError({
          message: timedOut
            ? "Saving that annotation timed out. Try again."
            : retryable
              ? "Couldn’t save that annotation. Try again."
              : refused
                ? NOT_ALLOWED_NOTE
                : "That annotation could not be saved safely.",
          retryable,
        });
        console.warn("[draw:canvas:stroke-save-failed]", {
          reason: result.reason,
          kind: stroke.kind,
          pageKey: stroke.pageKey,
        });
        return false;
      };
      const saving = commit();
      options?.onShown?.(tempId);
      return saving;
    },
    [
      addOptimisticAnnotation,
      removeOptimisticAnnotation,
      reconcileCreatedMark,
      requireActiveViewer,
      strokeStyles,
      walkthroughId,
      gate,
      beginSave,
      endSave,
      keepForRetry,
      onCreateConfirmed,
      newMarkLayerIdRef,
    ],
  );

  const commitSavedStrokeMutation = useCallback(
    async (
      /** What to save, or a function that says so once it is this one's turn. */
      wanted: SavedStrokeMutation[] | (() => SavedStrokeMutation[]),
      mutationId: string,
      historyGroupId: string | null = null,
      replayTempId?: string,
    ): Promise<void> => {
      if (!requireActiveViewer()) return;
      let changes: SavedStrokeMutation[] = [];
      if (typeof wanted !== "function") {
        // Locked marks keep still: they can only be unlocked or reordered.
        changes = wanted.filter((change) =>
          lockedChangeAllowed(change.annotation.stroke, change.stroke),
        );
        if (changes.length === 0) {
          if (wanted.length === 0) return;
          retryRef.current = null;
          setMutationError(null);
          // Nothing failed: Survey's calm note, not the red one.
          showToast("That annotation is locked. Unlock it first.", "info");
          return;
        }
      }
      const showQueued = () => {
        for (const { annotation, stroke } of changes) {
          const inLine = queuedEditsRef.current.get(annotation.id) ?? [];
          queuedEditsRef.current.set(annotation.id, [...inLine, { mutationId, stroke }]);
          if (stroke) setAnnotationPatch(annotation.id, { ...confirmedPatch(annotation), stroke });
          else markAnnotationDeleted(annotation.id);
        }
      };
      const leaveQueue = () => {
        for (const [id, inLine] of queuedEditsRef.current) {
          const rest = inLine.filter((entry) => entry.mutationId !== mutationId);
          if (rest.length === inLine.length) continue;
          if (rest.length > 0) queuedEditsRef.current.set(id, rest);
          else queuedEditsRef.current.delete(id);
        }
      };
      /** What the mark shows once `stroke` is settled: a newer edit in line wins. */
      const shownStroke = (annotationId: string, stroke: AnnotationStroke) =>
        newestQueuedEdit(annotationId)?.stroke ??
        replayQueuesRef.current.get(annotationId)?.pending ??
        stroke;
      /** Puts a change that can't be sent back to how the mark was. */
      const putBack = (change: SavedStrokeMutation) => {
        const { annotation } = change;
        if (change.stroke) {
          setAnnotationPatch(annotation.id, {
            ...confirmedPatch(annotation),
            stroke: shownStroke(annotation.id, annotation.stroke),
          });
        } else if (newestQueuedEdit(annotation.id)?.stroke !== null) {
          restoreAnnotationDeleted(annotation.id);
        }
      };

      const commit = async (): Promise<void> => {
        beginSave();
        const turn = gate.takeTurn();
        if (turn) {
          showQueued();
          await turn;
          leaveQueue();
        }
        let gateHeld = true;
        const releaseGate = () => {
          if (!gateHeld) return;
          gateHeld = false;
          gate.release();
          endSave();
        };
        try {
          await send(releaseGate, turn !== null);
        } finally {
          releaseGate();
        }
      };

      const send = async (releaseGate: () => void, waited: boolean) => {
        // A retry sends the same changes again.
        if (typeof wanted === "function" && changes.length === 0) changes = wanted();
        // While this waited, its marks may have been saved for the first time or
        // moved on by the change before it.
        let settled = changes.map((change) => {
          const saved = remappedMarksRef.current.get(change.annotation.id);
          const id = saved?.id ?? change.annotation.id;
          let revision = saved?.revision ?? change.annotation.revision;
          while (revision !== undefined && ownRevisionsRef.current.has(`${id}:${revision}`)) {
            revision = ownRevisionsRef.current.get(`${id}:${revision}`);
          }
          return id === change.annotation.id && revision === change.annotation.revision
            ? change
            : { ...change, annotation: { ...change.annotation, id, revision } };
        });
        if (waited) {
          // Drawn offline and deleted before it was ever sent: just take it off.
          settled = settled.filter(({ annotation, stroke }) => {
            if (stroke || !isPendingMarkId(walkthroughId, annotation.id)) return true;
            dropPendingMark(walkthroughId, annotation.id);
            deletedPendingRef.current.add(annotation.id);
            removeOptimisticAnnotation(annotation.id);
            return false;
          });
        }
        if (settled.length === 0) return;
        const refuse = (message: string) => {
          if (waited) settled.forEach(putBack);
          retryRef.current = null;
          setMutationError({ message, retryable: false });
        };
        if (settled.some((change) => isPendingMarkId(walkthroughId, change.annotation.id))) {
          refuse("This mark is still waiting to be saved. Edit it once the connection is back.");
          return;
        }
        const preparedChanges: SavedStrokeMutation[] = [];
        const operations: AnnotationMutationOperation[] = [];
        for (const change of settled) {
          // Its own save failed, so there is nothing to change; that says so.
          if (waited && change.annotation.id.startsWith("optimistic-")) continue;
          const revision = change.annotation.revision;
          if (!isValidAnnotationRevision(revision)) {
            refuse("This stroke needs to reload before it can be changed.");
            return;
          }
          const geometry = change.stroke
            ? canonicalGeometry(change.stroke)
            : null;
          if (change.stroke && !geometry) {
            refuse("That annotation can’t be saved safely.");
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
              setAnnotationPatch(patch.annotationId, { ...local, stroke: shownStroke(patch.annotationId, patch.stroke) });
              if (replayTempId) {
                remappedMarksRef.current.set(replayTempId, { ...preparedChanges[0]!.annotation, ...local });
              }
            }
          }
          retryRef.current = null;
          setMutationError({ message: OFFLINE_MARK_NOTE, retryable: false });
          return true;
        };

        if (failedSavesRef.current.length === 0) setMutationError(null);
        let result: Awaited<ReturnType<typeof mutateSavedAnnotationsAction>> = {
          ok: false,
          reason: "Save failed.",
        };
        let unreachable = false;
        try {
          for (const change of preparedChanges) {
            if (change.stroke) {
              setAnnotationPatch(change.annotation.id, {
                stroke: shownStroke(change.annotation.id, change.stroke),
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
          noteOwnRevisions(result.annotations);
          for (let index = 0; index < preparedChanges.length; index += 1) {
            const change = preparedChanges[index]!;
            const authoritative = result.annotations[index]!;
            if (change.stroke && authoritative.stroke) {
              const confirmed = {
                stroke: authoritative.stroke,
                revision: authoritative.revision,
                updated_at: authoritative.updatedAt,
              };
              setAnnotationPatch(change.annotation.id, {
                ...confirmed,
                stroke: shownStroke(change.annotation.id, authoritative.stroke),
              });
              if (replayTempId) {
                remappedMarksRef.current.set(replayTempId, { ...change.annotation, ...confirmed });
              }
            }
          }
          // This newer version is the one to keep: an older edit of the same mark
          // that failed is not sent again.
          failedSavesRef.current = failedSavesRef.current.filter(
            (failed) => !preparedChanges.some((change) => failed.ids.includes(change.annotation.id)),
          );
          clearSaveError();
          onSavedMutationConfirmed?.(preparedChanges, result.annotations, {
            historyGroupId,
          });
          return;
        }

        preparedChanges.forEach(putBack);
        const reason = !result.ok ? result.reason : "Save failed.";
        const stale = /changed|refresh/i.test(reason);
        const timedOut = /timed out/i.test(reason);
        const refused = NO_LONGER_ALLOWED.test(reason);
        if (refused) askAccessNow();
        if (stale || refused) retryRef.current = null;
        else keepForRetry(preparedChanges.map((change) => change.annotation.id), commit);
        setMutationError({
          message: stale
            ? "Someone else changed that annotation first, so your change wasn’t saved."
            : refused
              ? NOT_ALLOWED_NOTE
              : timedOut
              ? "Saving that annotation change timed out. The previous version was restored. Try again."
              : "Couldn’t save that annotation change. The previous version was restored. Try again.",
          retryable: !stale && !refused,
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
      removeOptimisticAnnotation,
      restoreAnnotationDeleted,
      setAnnotationPatch,
      walkthroughId,
      beginSave,
      endSave,
      clearSaveError,
      keepForRetry,
      newestQueuedEdit,
      noteOwnRevisions,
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
      const batches = saveBatches(saved.map((annotation) => ({ annotation, stroke: null })));
      const groupId = historyGroupId ?? (batches.length > 1 ? cryptoRandomUuid() : null);
      await Promise.all(batches.map((batch) => commitSavedStrokeMutation(batch, cryptoRandomUuid(), groupId)));
    },
    [commitSavedStrokeMutation, dropUnsavedMarks],
  );

  const handleStrokeUpdated = useCallback(
    async (annotation: AnnotationRecord, stroke: AnnotationStroke) => {
      // Behind an edit already in line, so the newest one is saved last.
      if (newestQueuedEdit(annotation.id)) {
        await commitSavedStrokeMutation([{ annotation, stroke }], cryptoRandomUuid());
        return;
      }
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
    [addOptimisticAnnotation, commitSavedStrokeMutation, newestQueuedEdit, queueRemappedEdit, requireActiveViewer, setAnnotationPatch, walkthroughId],
  );

  const handlePartialErase = useCallback(
    async (changes: SavedStrokeMutation[], stepGroupId: string | null = null) => {
      const batches = saveBatches(changes);
      const historyGroupId = stepGroupId ?? (batches.length > 1 ? cryptoRandomUuid() : null);
      await Promise.all(batches.map((batch) => commitSavedStrokeMutation(batch, cryptoRandomUuid(), historyGroupId)));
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
    failedSavesRef.current = [];
    retryRef.current = null;
    setMutationError(null);
  }, []);

  // Closing or reloading the page while marks are still in line: keep them on
  // this device, as offline marks are, and the next open sends them. Each goes
  // up under its own mutation id, so one that did land is not doubled.
  useEffect(() => {
    if (isDeviceWalkthrough(walkthroughId)) return;
    const shelve = () => {
      for (const mark of unsavedMarksRef.current.values()) {
        const edited = pendingEditsRef.current.get(mark.tempId);
        if (keepPendingMark(walkthroughId, edited ? { ...mark, editedStroke: edited } : mark)) {
          shelvedMarksRef.current.add(mark.tempId);
        }
      }
    };
    window.addEventListener("pagehide", shelve);
    return () => window.removeEventListener("pagehide", shelve);
  }, [walkthroughId]);

  // Shows marks drawn offline again after a reload, and sends them when the
  // walkthrough opens and whenever the connection comes back (KAL-687).
  const commitSavedRef = useRef(commitSavedStrokeMutation);
  useEffect(() => {
    commitSavedRef.current = commitSavedStrokeMutation;
  }, [commitSavedStrokeMutation]);
  useEffect(() => {
    if (!ownsActiveViewer || isDeviceWalkthrough(walkthroughId)) return;
    noteMarksShown(walkthroughId);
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
            message: "A change made with no connection wasn’t saved, because someone else changed that annotation first.",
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
    noteOwnRevisions,
    isOwnRevision,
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

export function cryptoRandomUuid(): string {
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
