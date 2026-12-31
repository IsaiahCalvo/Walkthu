"use client";

import { tellWorkRefused } from "@/lib/refused-work";
import { WALKTHROUGH_LOCKED } from "@/lib/walkthrough-lock-copy";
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
import { keptRow, type ReplayOperation } from "./annotation-history-mutation";
import { createMarkSaveBatch, type MarkSaveBatch } from "./mark-save-batch";
import { addSaveSize, fitsOneSave, markSaveSize, type SaveSize } from "./save-size";
import { useViewerActiveState } from "../viewer-active-state";
import type { StrokeStyleState } from "./stroke-style-store";
import {
  optimisticAnnotationRecord,
  savedAnnotationToRecord,
  strokePayloadForLiveStroke,
  type LiveStroke,
  savedMarkId,
  type OptimisticAnnotationPatch,
  type UndoneMarks,
} from "./stroke-layer-model";
import { canonicalGeometry } from "./geometry-eraser";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { noteMarksShown } from "@/lib/desktop/marks-shown";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { beginSaveInFlight, endSaveInFlight } from "@/lib/saves-in-flight";
import { keptWords, mayArrive } from "@/lib/server-reach";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import type { Settle } from "@/lib/in-flight";
import {
  flushPendingMarkChanges,
  flushPendingMarks,
  hasPendingMarkChangeFor,
  hearSentMarks,
  isMadeHere,
  isPendingMarkId,
  keepPendingMark,
  keepPendingMarkChange,
  countMarksToSend,
  listPendingMarkChanges,
  listPendingMarks,
  listTakenOffMarks,
  markChangesInFlight,
  marksInFlight,
  noteMadeHere,
  takeOffPendingMark,
  type PendingMark,
  type PendingMarkChange,
  type SavedMark,
} from "./stroke-outbox";

/** By then this tab reads what another one took off this device. */
const OTHER_TAB_WROTE_MS = 300;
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

/**
 * A change still in line, as the offline outbox keeps one. `revisions` is what
 * the changes before it leave each mark at. A mark not saved yet is left out:
 * it is kept with its newest look instead.
 */
function pendingChangeRow(
  mutationId: string,
  changes: SavedStrokeMutation[],
  revisions: ReadonlyMap<string, number>,
): PendingMarkChange | null {
  const row: PendingMarkChange = { mutationId, operations: [], patches: [] };
  for (const { annotation, stroke: wanted } of changes) {
    if (annotation.id.startsWith("optimistic-")) continue;
    const expectedRevision = revisions.get(annotation.id) ?? annotation.revision;
    if (!isValidAnnotationRevision(expectedRevision)) return null;
    const geometry = wanted ? canonicalGeometry(wanted) : null;
    if (wanted && !geometry) return null;
    const stroke = wanted && geometry ? { ...wanted, geometry } : null;
    row.operations.push(
      stroke
        ? { type: "update", annotationId: annotation.id, expectedRevision, stroke }
        : { type: "delete", annotationId: annotation.id, expectedRevision },
    );
    row.patches.push({ annotationId: annotation.id, stroke, revision: expectedRevision + 1 });
  }
  return row.operations.length > 0 ? row : null;
}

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

export type StrokeStepMeta = {
  historyGroupId?: string | null;
  /** Kept on this device, not saved yet: the step does not wait for a save. */
  offline?: boolean;
  /** Changed at once on this device, with no turn in the line of saves. */
  apart?: boolean;
};

/** The server saves a new mark as its first version. */
const FIRST_REVISION = 1;

/** A mark drawn offline under the id and version it will have once saved. */
function asSavedMark(mark: PendingMark): AnnotationRecord {
  return { ...mark.record, id: mark.input.annotationId, revision: FIRST_REVISION };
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
const LOCKED_NOTE = "That wasn’t saved, because this document is locked.";
/** A save that failed without an answer. A locked walk fails this way (`walkthrough-action-access.ts`). */
const thrownReason = (error: unknown) => {
  const message = errorMessage(error);
  if (message.includes(WALKTHROUGH_LOCKED)) return WALKTHROUGH_LOCKED;
  return /timed?\s*out|504|gateway/i.test(message) ? "Save timed out. Try again." : "Save failed.";
};
const refusedWords = (reason: string) => (/locked/i.test(reason) ? LOCKED_NOTE : NOT_ALLOWED_NOTE);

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
  onSaveBegun,
  onCreateConfirmed,
  onSavedMutationConfirmed,
  onOfflineRowsSaved,
  onChangedElsewhere,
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
  /** A change starts to be saved: how its marks were before, for an Undo meanwhile. Gives what to call at its end. */
  onSaveBegun?: (before: UndoneMarks, historyGroupId: string | null) => () => void;
  onCreateConfirmed?: (
    annotation: AnnotationRecord,
    meta?: StrokeStepMeta,
  ) => void;
  onSavedMutationConfirmed?: (
    changes: SavedStrokeMutation[],
    rows: AnnotationMutationRow[],
    meta?: StrokeStepMeta,
  ) => void;
  /** Marks and edits kept offline have arrived: their steps are made already. */
  onOfflineRowsSaved?: (rows: AnnotationMutationRow[]) => void;
  /** Someone else changed these marks first: what is saved must be shown. */
  onChangedElsewhere?: (annotationIds: string[], meta?: { offline?: boolean }) => void;
  /** Layers (Nightly): the layer new marks go on; null leaves marks unlayered. */
  newMarkLayerIdRef?: { readonly current: string | null };
}) {
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  // Once this walk was on screen, its marks are this viewer's to send, also
  // behind Home or another tab (marks-shown.ts), until its tab closes.
  const [takenWalk, setTakenWalk] = useState(ownsActiveViewer ? walkthroughId : null);
  if (ownsActiveViewer && takenWalk !== walkthroughId) setTakenWalk(walkthroughId);
  const sendsMarks = takenWalk === walkthroughId;
  const [mutationError, setMutationError] = useState<{
    message: string;
    retryable: boolean;
    /** News, not trouble: the work is safe on this device. */
    kept?: true;
  } | null>(null);
  // Said once for a time with no connection, not again with every mark.
  const toldKeptRef = useRef(false);
  const tellKept = useCallback((message: string) => {
    const told = toldKeptRef.current;
    setMutationError((now) => (!told ? { message, retryable: false, kept: true } : now?.kept ? now : null));
    toldKeptRef.current = true;
  }, []);
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const localMutationGate = useAnnotationMutationGate();
  const gate = mutationGate ?? localMutationGate;
  const [mutationBusy, setMutationBusy] = useState(false);
  const pendingEditsRef = useRef(new Map<string, AnnotationStroke>());
  // New marks on their way to the server, as they were drawn.
  const drawnRef = useRef(new Map<string, AnnotationRecord>());
  const remappedMarksRef = useRef(new Map<string, AnnotationRecord>());
  const replayQueuesRef = useRef(new Map<string, {
    pending: AnnotationStroke | null;
    /** The edit being saved now, which `pending` follows. */
    sending?: AnnotationStroke;
    /** Its Undo step was made when it was drawn offline. */
    stepMade?: boolean;
  }>());
  const deletedPendingRef = useRef(new Set<string>());
  // Marks drawn offline and taken off again before they were sent, by the id
  // they would have had: Undo and Redo put them back.
  const takenOffRef = useRef(new Map<string, PendingMark>());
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
  // Marks taken off here, by the revision that did it (an Undo of a new mark).
  const takenOffAtRef = useRef(new Map<string, number>());
  const noteOwnRevisions = useCallback(
    (rows: ReadonlyArray<{ id: string; revision: number; deletedAt?: string | null }>) => {
      for (const row of rows) {
        ownRevisionsRef.current.set(`${row.id}:${row.revision - 1}`, row.revision);
        if (row.deletedAt) takenOffAtRef.current.set(row.id, row.revision);
        else takenOffAtRef.current.delete(row.id);
      }
    },
    [],
  );
  /** A change that never went in: its revisions are someone else's now. */
  const forgetOwnRevisions = useCallback((patches: ReadonlyArray<{ annotationId: string; revision: number }>) => {
    for (const { annotationId, revision } of patches) {
      ownRevisionsRef.current.delete(`${annotationId}:${revision - 1}`);
      if (takenOffAtRef.current.get(annotationId) === revision) takenOffAtRef.current.delete(annotationId);
    }
  }, []);
  const isOwnRevision = useCallback(
    (annotationId: string, revision: number) => ownRevisionsRef.current.has(`${annotationId}:${revision - 1}`),
    [],
  );
  // New marks the server has not answered for yet.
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
    stepMade = false,
  ) => {
    const existing = replayQueuesRef.current.get(real.id);
    if (existing) {
      existing.pending = stroke;
      existing.stepMade = stepMade;
      setAnnotationPatch(real.id, { ...confirmedPatch(real), stroke });
      return;
    }

    const queue: { pending: AnnotationStroke | null; sending?: AnnotationStroke; stepMade?: boolean } = { pending: stroke, stepMade };
    replayQueuesRef.current.set(real.id, queue);
    try {
      while (queue.pending) {
        await commitSavedRef.current(
          () => {
            const latest = remappedMarksRef.current.get(tempId) ?? real;
            const edit = queue.pending;
            queue.pending = null;
            if (edit) queue.sending = edit;
            return edit ? [{ annotation: latest, stroke: edit }] : [];
          },
          cryptoRandomUuid(), null, tempId, () => queue.stepMade === true,
        );
      }
    } finally {
      replayQueuesRef.current.delete(real.id);
    }
  }, [setAnnotationPatch]);

  const reconcileCreatedMark = useCallback(
    (tempId: string, real: AnnotationRecord, storedEdit?: AnnotationStroke, stepMade = false) => {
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
        void queueRemappedEdit(tempId, real, edited, stepMade);
      } else {
        replaceOptimisticAnnotation(tempId, real);
      }
    },
    [markAnnotationDeleted, queueRemappedEdit, replaceOptimisticAnnotation],
  );

  /**
   * The saved mark takes its stand-in's place here, and nothing more is sent
   * for it: `edit`, its later edit, waits in line on this device.
   */
  const showCreatedMark = useCallback(
    (tempId: string, real: AnnotationRecord, edit?: PendingMarkChange) => {
      const [patch] = edit?.patches ?? [];
      const edited = patch?.stroke ? { stroke: patch.stroke, revision: patch.revision, updated_at: real.updated_at } : null;
      remappedMarksRef.current.set(tempId, { ...real, ...edited });
      pendingEditsRef.current.delete(tempId);
      replaceOptimisticAnnotation(tempId, real);
      if (edited) setAnnotationPatch(real.id, edited);
    },
    [replaceOptimisticAnnotation, setAnnotationPatch],
  );

  const keepWhileSending = useCallback(
    (tempId: string, mark: PendingMark): Settle => {
      if (isDeviceWalkthrough(walkthroughId)) return () => {};
      return marksInFlight.track(tempId, {
        walkthroughId,
        tempId,
        mark: () => {
          const inLine = newestQueuedEdit(tempId);
          // Deleted while it was still on its way.
          // The server may have it by then, so its delete is kept.
          if (inLine && !inLine.stroke) return { ...mark, takenOff: true };
          const editedStroke = inLine?.stroke ?? pendingEditsRef.current.get(tempId);
          return editedStroke ? { ...mark, editedStroke } : mark;
        },
      });
    },
    [newestQueuedEdit, walkthroughId],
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
        const ended = onSaveBegun?.(new Map([[annotationId, null]]), options?.historyGroupId ?? null);
        drawnRef.current.set(tempId, optimisticRecord);
        try {
          return await save();
        } finally {
          drawnRef.current.delete(tempId);
          ended?.();
        }
      };
      const save = async (): Promise<boolean> => {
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
        // Kept on this device if the page is put away before the answer.
        const sentWhileOnline = mayArrive() ? ({ maybeSent: true } as const) : {};
        const settle = keepWhileSending(tempId, { tempId, input, record: optimisticRecord, ...sentWhileOnline });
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
              : thrownReason(error),
          };
        } finally {
          gate.release();
          endSave();
          settle("done");
        }

        // Offline (KAL-687): keep the mark on the page and send it when the
        // connection is back. A file kept only on this device never gets here.
        const kept: PendingMark = {
          tempId, input,
          record: { ...optimisticRecord, stroke: pendingEditsRef.current.get(tempId) ?? payload },
          editedStroke: pendingEditsRef.current.get(tempId),
          ...sentWhileOnline,
        };
        if (unreachable && !isDeviceWalkthrough(walkthroughId) && keepPendingMark(walkthroughId, kept)) {
          retryRef.current = null;
          tellKept(keptWords("mark"));
          onCreateConfirmed?.(asSavedMark(kept), { historyGroupId: options?.historyGroupId ?? null, offline: true });
          return false;
        }

        if (result.ok) {
          const real = savedAnnotationToRecord(result.annotation);
          // First of all: a change made while it was on its way takes the gate
          // in `reconcileCreatedMark`, and a step told then is not kept.
          onCreateConfirmed?.(real, { historyGroupId: options?.historyGroupId ?? null });
          reconcileCreatedMark(tempId, real);
          if (failedSavesRef.current.length === 0) retryRef.current = null;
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
        const refused = NO_LONGER_ALLOWED.test(result.reason);
        const retryable = !refused && !/invalid|not found/i.test(result.reason);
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
                ? refusedWords(result.reason)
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
      tellKept,
      keepWhileSending,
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
      onSaveBegun,
      onCreateConfirmed,
      newMarkLayerIdRef,
    ],
  );

  /**
   * Edits (or takes off, with no stroke) a mark drawn offline that has not been
   * sent. Answers with the row it stands for, or null when it is not waiting.
   */
  const changeUnsentMark = useCallback(
    (tempId: string, stroke: AnnotationStroke | null): AnnotationMutationRow | null => {
      const pending = listPendingMarks(walkthroughId).find((mark) => mark.tempId === tempId);
      if (!pending) return null;
      const id = pending.input.annotationId;
      const updatedAt = new Date().toISOString();
      if (!stroke) {
        takenOffRef.current.set(id, pending);
        takeOffPendingMark(walkthroughId, tempId);
        deletedPendingRef.current.add(tempId);
        pendingEditsRef.current.delete(tempId);
        removeOptimisticAnnotation(tempId);
        return keptRow(id, FIRST_REVISION, updatedAt, null);
      }
      const record = { ...pending.record, stroke };
      if (!keepPendingMark(walkthroughId, { ...pending, record, editedStroke: stroke })) return null;
      pendingEditsRef.current.set(tempId, stroke);
      addOptimisticAnnotation(record);
      return keptRow(id, FIRST_REVISION, updatedAt, stroke);
    },
    [addOptimisticAnnotation, removeOptimisticAnnotation, walkthroughId],
  );

  /** Changes marks that wait to be sent, as one Undo step. Answers with the rest. */
  const changeUnsentMarks = useCallback(
    (changes: SavedStrokeMutation[], historyGroupId: string | null, apart = true): SavedStrokeMutation[] => {
      const rest: SavedStrokeMutation[] = [];
      const done: SavedStrokeMutation[] = [];
      const rows: AnnotationMutationRow[] = [];
      for (const change of changes) {
        const row = lockedChangeAllowed(change.annotation.stroke, change.stroke)
          ? changeUnsentMark(change.annotation.id, change.stroke)
          : null;
        if (!row) {
          rest.push(change);
          continue;
        }
        done.push({
          annotation: { ...change.annotation, id: row.id, revision: FIRST_REVISION },
          stroke: change.stroke,
        });
        rows.push(row);
      }
      if (done.length > 0) onSavedMutationConfirmed?.(done, rows, { historyGroupId, offline: true, apart });
      return rest;
    },
    [changeUnsentMark, onSavedMutationConfirmed],
  );

  /** One mark's part of an Undo or Redo, when that mark was never sent. */
  const replayUnsentMark = useCallback(
    (operation: ReplayOperation): AnnotationMutationRow | null => {
      const id = operation.annotationId;
      if (operation.type !== "restore") {
        return changeUnsentMark(`optimistic-${id}`, operation.type === "update" ? operation.stroke : null);
      }
      const mark = takenOffRef.current.get(id);
      if (!mark || !keepPendingMark(walkthroughId, mark)) return null;
      takenOffRef.current.delete(id);
      deletedPendingRef.current.delete(mark.tempId);
      if (mark.editedStroke) pendingEditsRef.current.set(mark.tempId, mark.editedStroke);
      restoreAnnotationDeleted(id);
      addOptimisticAnnotation(mark.record);
      flushRef.current();
      return keptRow(id, FIRST_REVISION, mark.record.updated_at, mark.record.stroke);
    },
    [addOptimisticAnnotation, changeUnsentMark, restoreAnnotationDeleted, walkthroughId],
  );

  const commitSavedStrokeMutation = useCallback(
    async (
      /** What to save, or a function that says so once it is this one's turn. */
      wanted: SavedStrokeMutation[] | (() => SavedStrokeMutation[]),
      mutationId: string,
      historyGroupId: string | null = null,
      replayTempId?: string,
      /** True when the Undo step was made before this save. */
      stepMade?: () => boolean,
    ): Promise<void> => {
      // A replay is the rest of a save already made, which goes on behind Home.
      if (!replayTempId && !requireActiveViewer()) return;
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

      const asSavedNow = (all: SavedStrokeMutation[]) =>
        all.map((change) => {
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

      /** Exactly what went out, once it has. */
      let sentRow: PendingMarkChange | null = null;
      let settle: Settle = () => {};
      /** This change as an offline one, for a page put away before its answer. */
      const unsentRow = (revisions: Map<string, number>): PendingMarkChange | null => {
        const row = sentRow ?? pendingChangeRow(mutationId, asSavedNow(changes), revisions);
        for (const patch of row?.patches ?? []) revisions.set(patch.annotationId, patch.revision);
        return row;
      };

      const commit = async (): Promise<void> => {
        sentRow = null;
        settle = isDeviceWalkthrough(walkthroughId)
          ? () => {}
          : markChangesInFlight.track(walkthroughId, { walkthroughId, mutationId, row: unsentRow });
        beginSave();
        const ended = stepMade?.() || changes.length === 0
          ? undefined
          : onSaveBegun?.(new Map(changes.map(({ annotation }) => [savedMarkId(annotation.id), annotation])), historyGroupId);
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
          // After the new versions are noted: what is still in line builds on them.
          settle("done");
          releaseGate();
          ended?.();
        }
      };

      const send = async (releaseGate: () => void, waited: boolean) => {
        // A retry sends the same changes again.
        if (typeof wanted === "function" && changes.length === 0) changes = wanted();
        // While this waited, its marks may have been saved for the first time or
        // moved on by the change before it.
        // One taken off while this waited is left out: the server would refuse the
        // rest with it, and an Undo of this would show it again.
        let settled = asSavedNow(changes).filter(
          ({ annotation }) => (annotation.revision ?? Infinity) > (takenOffAtRef.current.get(annotation.id) ?? 0),
        );
        // Drawn offline and never sent: changed on this device alone. With saved
        // marks in the same go, one Undo takes both back.
        if (settled.some((change) => isPendingMarkId(walkthroughId, change.annotation.id))) {
          const groupId = historyGroupId ?? cryptoRandomUuid();
          const rest = changeUnsentMarks(settled, groupId, false);
          if (rest.length > 0) historyGroupId = groupId;
          settled = rest;
        }
        if (settled.length === 0) return;
        const refuse = (message: string) => {
          if (waited) settled.forEach(putBack);
          retryRef.current = null;
          setMutationError({ message, retryable: false });
        };
        if (settled.some((change) => isPendingMarkId(walkthroughId, change.annotation.id))) {
          refuse("There is no room left on this device to keep that change.");
          return;
        }
        const preparedChanges: SavedStrokeMutation[] = [];
        const operations: AnnotationMutationOperation[] = [];
        for (const change of settled) {
          // Its own save failed, which said so, or an Undo took it off since.
          if (change.annotation.id.startsWith("optimistic-")) continue;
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
        const outgoing: PendingMarkChange = {
          mutationId,
          operations,
          patches: preparedChanges.map((change) => ({
            annotationId: change.annotation.id,
            stroke: change.stroke,
            revision: (change.annotation.revision ?? 0) + 1,
          })),
        };

        // Offline (KAL-688): keep the edit on this device, in order, and send it
        // later. The mark takes the revision the server will give it.
        const keepForLater = () => {
          if (isDeviceWalkthrough(walkthroughId)) return false;
          const { patches } = outgoing;
          if (!keepPendingMarkChange(walkthroughId, outgoing)) return false;
          settle("kept");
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
          tellKept(keptWords("change"));
          releaseGate();
          const rows = patches.map((patch) => keptRow(patch.annotationId, patch.revision, now, patch.stroke));
          noteOwnRevisions(rows);
          if (stepMade?.()) onOfflineRowsSaved?.(rows);
          else onSavedMutationConfirmed?.(preparedChanges, rows, { historyGroupId, offline: true });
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
              flushRef.current();
              return;
            }
          }

          sentRow = outgoing;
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
              : thrownReason(error),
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
          if (stepMade?.()) onOfflineRowsSaved?.(result.annotations);
          else onSavedMutationConfirmed?.(preparedChanges, result.annotations, { historyGroupId });
          return;
        }

        preparedChanges.forEach(putBack);
        const reason = !result.ok ? result.reason : "Save failed.";
        const stale = /changed|refresh/i.test(reason);
        const timedOut = /timed out/i.test(reason);
        const refused = NO_LONGER_ALLOWED.test(reason);
        if (refused) askAccessNow();
        if (stale || refused) onChangedElsewhere?.(preparedChanges.map((change) => change.annotation.id));
        if (stale || refused) retryRef.current = null;
        else keepForRetry(preparedChanges.map((change) => change.annotation.id), commit);
        setMutationError({
          message: stale
            ? "Someone else changed that annotation first, so your change wasn’t saved."
            : refused
              ? refusedWords(reason)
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
      tellKept,
      markAnnotationDeleted,
      gate,
      changeUnsentMarks,
      onSaveBegun,
      onChangedElsewhere,
      onOfflineRowsSaved,
      onSavedMutationConfirmed,
      requireActiveViewer,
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
      const step = historyGroupId ?? cryptoRandomUuid();
      const all = annotations.map((annotation) => ({ annotation, stroke: null }));
      const saved = changeUnsentMarks(all, step);
      if (saved.length === 0) return;
      const batches = saveBatches(saved);
      const groupId = historyGroupId ?? (batches.length > 1 || saved.length < all.length ? step : null);
      await Promise.all(batches.map((batch) => commitSavedStrokeMutation(batch, cryptoRandomUuid(), groupId)));
    },
    [changeUnsentMarks, commitSavedStrokeMutation],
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
          if (changeUnsentMarks([{ annotation, stroke }], null).length === 0) return;
          // Undone while it was being dragged: nothing holds it any more, and
          // showing it again would leave a mark that no save ever settles.
          if (!drawnRef.current.has(annotation.id)) return;
          pendingEditsRef.current.set(annotation.id, stroke);
          addOptimisticAnnotation({ ...annotation, stroke });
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
        queue.stepMade = false;
        setAnnotationPatch(annotation.id, { ...confirmedPatch(annotation), stroke: queue.pending });
        return;
      }
      await commitSavedStrokeMutation([{ annotation, stroke }], cryptoRandomUuid());
    },
    [addOptimisticAnnotation, changeUnsentMarks, commitSavedStrokeMutation, newestQueuedEdit, queueRemappedEdit, requireActiveViewer, setAnnotationPatch],
  );

  /**
   * Edits of a mark that is itself being saved are held back, so that only the
   * last of them is sent. An Undo pressed now is for that edit: it takes its
   * place in the line of saves, ahead of the Undo.
   */
  const lineUpHeldEdits = useCallback(() => {
    for (const [tempId, annotation] of drawnRef.current) {
      const stroke = pendingEditsRef.current.get(tempId);
      if (!stroke) continue;
      pendingEditsRef.current.delete(tempId);
      void commitSavedStrokeMutation([{ annotation, stroke }], cryptoRandomUuid());
    }
    for (const [id, queue] of replayQueuesRef.current) {
      const { pending: stroke, sending } = queue;
      const real = [...remappedMarksRef.current.values()].find((mark) => mark.id === id);
      if (!stroke || !sending || !real) continue;
      queue.pending = null;
      void commitSavedStrokeMutation([{ annotation: { ...real, stroke: sending }, stroke }], cryptoRandomUuid());
    }
  }, [commitSavedStrokeMutation]);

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

  // Shows marks drawn offline again after a reload, and sends them when the
  // walkthrough opens and whenever the connection comes back (KAL-687).
  const commitSavedRef = useRef(commitSavedStrokeMutation);
  useEffect(() => {
    commitSavedRef.current = commitSavedStrokeMutation;
  }, [commitSavedStrokeMutation]);
  const onRefusedRef = useRef(onChangedElsewhere);
  useEffect(() => {
    onRefusedRef.current = onChangedElsewhere;
  }, [onChangedElsewhere]);
  const onRowsSavedRef = useRef(onOfflineRowsSaved);
  useEffect(() => {
    onRowsSavedRef.current = onOfflineRowsSaved;
  }, [onOfflineRowsSaved]);
  useEffect(() => {
    if (!ownsActiveViewer || isDeviceWalkthrough(walkthroughId)) return;
    noteMarksShown(walkthroughId);
    for (const mark of listPendingMarks(walkthroughId)) {
      addOptimisticAnnotation(mark.record);
      if (mark.editedStroke) pendingEditsRef.current.set(mark.tempId, mark.editedStroke);
    }
    for (const mark of listTakenOffMarks(walkthroughId)) markAnnotationDeleted(mark.input.annotationId);
    const reopenedAt = new Date().toISOString();
    for (const change of listPendingMarkChanges(walkthroughId)) {
      for (const patch of change.patches) {
        if (patch.stroke) {
          if (patch.restored) addOptimisticAnnotation(patch.restored);
          restoreAnnotationDeleted(patch.annotationId);
          setAnnotationPatch(patch.annotationId, { stroke: patch.stroke, revision: patch.revision, updated_at: reopenedAt });
        } else {
          markAnnotationDeleted(patch.annotationId);
        }
      }
    }
    // Back on this walk: send now what still waits.
    flushRef.current();
  }, [
    addOptimisticAnnotation,
    markAnnotationDeleted,
    ownsActiveViewer,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    walkthroughId,
  ]);
  useEffect(() => {
    if (!sendsMarks || isDeviceWalkthrough(walkthroughId)) return;
    let cancelled = false;
    // A retry nobody asked for doesn't repeat "timed out, try again".
    let quiet = false;
    const retryPendingFlush = async () => {
      if (cancelled) return;
      quiet = false;
      setMutationError(null);
      await flush();
    };
    // Read as the database has them now. While they waited, this page left out
    // what it heard about them.
    const readAgain = (ids: string[]) => onRefusedRef.current?.(ids);
    const clearKeptNotes = () => {
      if (cancelled || countMarksToSend(walkthroughId) > 0 || listPendingMarkChanges(walkthroughId).length > 0) return;
      toldKeptRef.current = false;
      if (retryRef.current === retryPendingFlush) retryRef.current = null;
      setMutationError((current) =>
        current?.kept ||
        current?.message === PENDING_MARK_TIMEOUT_NOTE ||
        current?.message === PENDING_CHANGE_TIMEOUT_NOTE
          ? null
          : current,
      );
    };
    const changeSaved = (change: PendingMarkChange, rows: ReadonlyArray<Pick<AnnotationMutationRow, "id" | "revision" | "updatedAt"> & { stroke?: unknown }>) => {
      // A mark with a later change still in line already carries that
      // change and the revision it will end at. This older answer must not
      // set it back, or the next Undo is sent with a stale revision and refused.
      const waiting = new Set(
        listPendingMarkChanges(walkthroughId).flatMap((next) => next.patches.map((patch) => patch.annotationId)),
      );
      noteOwnRevisions(rows);
      onRowsSavedRef.current?.((rows as AnnotationMutationRow[]).filter((row) => !waiting.has(row.id)));
      change.patches.forEach((patch, index) => {
        const row = rows[index];
        if (patch.stroke && row?.stroke && !waiting.has(patch.annotationId)) {
          setAnnotationPatch(patch.annotationId, {
            stroke: row.stroke as AnnotationRecord["stroke"],
            revision: row.revision,
            updated_at: row.updatedAt,
          });
        }
      });
    };
    const changeRefused = (change: PendingMarkChange, tell: boolean) => {
      forgetOwnRevisions(change.patches);
      onRefusedRef.current?.(change.patches.map((patch) => patch.annotationId), { offline: true });
      if (!tell) return;
      retryRef.current = null;
      setMutationError({
        message: "A change made with no connection wasn’t saved, because someone else changed that annotation first.",
        retryable: false,
      });
    };
    const flushChanges = () =>
      flushPendingMarkChanges(walkthroughId, {
        mutate: (input) => throwIfNoAnswer(mutateSavedAnnotationsAction(input)),
        onSaved: (change, rows) => {
          if (cancelled) return;
          if (isMadeHere(change.mutationId)) changeSaved(change, rows);
          // Made in another tab: Undo here leaves it alone, as it does with
          // another person's.
          else readAgain(change.patches.map((patch) => patch.annotationId));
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
          const barred = NO_LONGER_ALLOWED.test(reason);
          if (barred) tellWorkRefused(reason);
          if (!cancelled) changeRefused(change, !barred);
        },
      });
    const markTakenOff = (mark: PendingMark, saved: SavedMark) => {
      // From here on Undo brings the saved one back.
      takenOffRef.current.delete(saved.id);
      deletedPendingRef.current.delete(mark.tempId);
      markAnnotationDeleted(saved.id);
      addOptimisticAnnotation(savedAnnotationToRecord(saved));
      onRowsSavedRef.current?.([keptRow(saved.id, saved.revision + 1, saved.updatedAt, null)]);
    };
    const markRefused = (mark: PendingMark) => {
      pendingEditsRef.current.delete(mark.tempId);
      removeOptimisticAnnotation(mark.tempId);
    };
    const flush = (): Promise<void> => {
      let markTimedOut = false;
      return flushPendingMarks(walkthroughId, {
        create: (input) => throwIfNoAnswer(createAnnotationAction(input)),
        onSaved: (mark, saved) => {
          if (cancelled) return;
          const real = savedAnnotationToRecord(saved);
          if (deletedPendingRef.current.delete(mark.tempId)) {
            // Deleted here while it was on its way up: delete the saved copy.
            void commitSavedRef.current([{ annotation: real, stroke: null }], cryptoRandomUuid(), null, mark.tempId);
            return;
          }
          if (!isMadeHere(mark.tempId)) {
            // Another tab may still show this one, and only one may send its edit.
            const revision = saved.revision + 1;
            const edit = mark.editedStroke && {
              mutationId: cryptoRandomUuid(),
              operations: [{ type: "update", annotationId: saved.id, expectedRevision: saved.revision, stroke: mark.editedStroke }],
              patches: [{ annotationId: saved.id, stroke: mark.editedStroke, revision }],
            };
            if (!edit || keepPendingMarkChange(walkthroughId, edit)) {
              showCreatedMark(mark.tempId, real, edit);
              return edit;
            }
          }
          onRowsSavedRef.current?.([keptRow(real.id, real.revision ?? FIRST_REVISION, real.updated_at, real.stroke)]);
          reconcileCreatedMark(mark.tempId, real, mark.editedStroke, true);
        },
        onTakenOff: (mark, saved) => {
          if (!cancelled) markTakenOff(mark, saved);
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
          tellWorkRefused(reason);
          if (!cancelled) markRefused(mark);
        },
      })
        .then(async (sent) => {
          if (cancelled || markTimedOut || countMarksToSend(walkthroughId) > 0) return;
          const changed = await flushChanges();
          if (sent + changed > 0) clearKeptNotes();
        })
        .catch(() => undefined);
    };
    // The same walk in another tab of this browser may be the one that sends
    // what was made here.
    const stopHearing = hearSentMarks(walkthroughId, (sent) => {
      if (sent.what === "change-saved" || sent.what === "change-refused") {
        const { change } = sent;
        const mine = isMadeHere(change.mutationId);
        // Its own answer is still on its way to this page.
        if (markChangesInFlight.standIns(walkthroughId).some(({ mutationId }) => mutationId === change.mutationId)) return;
        if (sent.what === "change-refused") changeRefused(change, mine);
        else {
          if (mine) changeSaved(change, sent.rows);
          readAgain(change.patches.map((patch) => patch.annotationId));
        }
      } else {
        const { mark } = sent;
        if (marksInFlight.has(mark.tempId) || remappedMarksRef.current.has(mark.tempId)) return;
        if (sent.what === "mark-refused") markRefused(mark);
        else if (sent.what === "mark-taken-off") markTakenOff(mark, sent.saved);
        else {
          const real = savedAnnotationToRecord(sent.saved);
          if (deletedPendingRef.current.delete(mark.tempId)) {
            void commitSavedRef.current([{ annotation: real, stroke: null }], cryptoRandomUuid(), null, mark.tempId);
            return;
          }
          onRowsSavedRef.current?.([keptRow(real.id, real.revision ?? FIRST_REVISION, real.updated_at, real.stroke)]);
          if (queuedEditsRef.current.get(mark.tempId)?.length) reconcileCreatedMark(mark.tempId, real);
          else {
            if (sent.edit) noteMadeHere(sent.edit.mutationId);
            showCreatedMark(mark.tempId, real, sent.edit);
          }
          if (!sent.edit) readAgain([real.id]);
        }
      }
      window.setTimeout(clearKeptNotes, OTHER_TAB_WROTE_MS);
    });
    const triggerFlush = () => {
      quiet = false;
      void flush();
    };
    flushRef.current = triggerFlush;
    triggerFlush();
    window.addEventListener("online", triggerFlush);
    const stopRetry = retryWhileOnline(() => {
      if (countMarksToSend(walkthroughId) + listPendingMarkChanges(walkthroughId).length === 0) return;
      quiet = true;
      void flush();
    });
    return () => {
      cancelled = true;
      stopHearing();
      flushRef.current = () => {};
      window.removeEventListener("online", triggerFlush);
      stopRetry();
    };
  }, [
    addOptimisticAnnotation,
    setAnnotationPatch,
    markAnnotationDeleted,
    forgetOwnRevisions,
    noteOwnRevisions,
    removeOptimisticAnnotation,
    reconcileCreatedMark,
    sendsMarks,
    showCreatedMark,
    walkthroughId,
  ]);

  return {
    handleStrokeFinalized,
    handleEraseAnnotation,
    handleDeleteAnnotations,
    handleStrokeUpdated,
    handlePartialErase,
    lineUpHeldEdits,
    reportPartialEraseRejected,
    mutationError,
    retryMutation,
    dismissMutationError,
    discardMutationRetry: dismissMutationError,
    mutationBusy,
    noteOwnRevisions,
    isOwnRevision,
    replayUnsentMark,
    sendKeptChanges: useCallback(() => flushRef.current(), []),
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

export function isOfflineNetworkError(error: unknown): boolean {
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
