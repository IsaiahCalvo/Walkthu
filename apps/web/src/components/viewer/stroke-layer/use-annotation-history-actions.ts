"use client";

import { useCallback } from "react";
import type { AnnotationMutationRow } from "@/lib/annotation-mutation";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { mutateSavedAnnotationsAction, throwIfNoAnswer } from "@/lib/device-walkthrough/annotation-saves";
import type { OptimisticAnnotationPatch } from "./stroke-layer-model";
import {
  keptRow,
  recordForRow,
  renewHistoryCommand,
  type AnnotationHistoryChange,
  type AnnotationHistoryMutationCommand,
  type ReplayOperation,
} from "./annotation-history-mutation";
import { hasPendingMarkChangeFor, keepPendingMarkChange } from "./stroke-outbox";
import { isOfflineNetworkError } from "./use-stroke-annotation-actions";

/** Where an Undo or Redo goes when the server can't be reached. */
export type OfflineReplay = {
  /** Replays the step on a mark that was never sent. Null when it is not one. */
  onUnsentMark: (operation: ReplayOperation) => AnnotationMutationRow | null;
  /** Sends what waits, if the server is there. */
  sendKept: () => void;
};

/**
 * Keeps a replayed step on this device, behind the edits already waiting there.
 * Answers with the rows the server will give it, or null with no room left.
 */
function keepReplay(
  walkthroughId: string,
  mutationId: string,
  changes: readonly AnnotationHistoryChange[],
): AnnotationMutationRow[] | null {
  if (isDeviceWalkthrough(walkthroughId)) return null;
  const updatedAt = new Date().toISOString();
  const rows = changes.map(({ annotation, operation }) =>
    keptRow(
      operation.annotationId,
      operation.expectedRevision + 1,
      updatedAt,
      operation.type === "update" ? operation.stroke : operation.type === "restore" ? annotation.stroke : null,
    ),
  );
  const kept = keepPendingMarkChange(walkthroughId, {
    mutationId,
    operations: changes.map(({ operation }) => operation),
    patches: rows.map((row, index) => ({
      annotationId: row.id,
      stroke: row.stroke ?? null,
      revision: row.revision,
      ...(changes[index]!.operation.type === "restore"
        ? { restored: { ...changes[index]!.annotation, revision: row.revision } }
        : {}),
    })),
  });
  return kept ? rows : null;
}

type ShownMarks = {
  setAnnotationPatch: (annotationId: string, patch: OptimisticAnnotationPatch) => void;
  markAnnotationDeleted: (annotationId: string) => void;
  restoreAnnotationDeleted: (annotationId: string) => void;
};

function useShownChange({ setAnnotationPatch, markAnnotationDeleted, restoreAnnotationDeleted }: ShownMarks) {
  const applyOptimistic = useCallback(
    (change: AnnotationHistoryMutationCommand["undo"]["changes"][number]) => {
      if (change.operation.type === "delete") {
        markAnnotationDeleted(change.annotation.id);
        return;
      }
      restoreAnnotationDeleted(change.annotation.id);
      if (change.operation.type === "update") {
        setAnnotationPatch(change.annotation.id, {
          stroke: change.operation.stroke,
          revision: change.operation.expectedRevision,
          updated_at: change.annotation.updated_at,
        });
      } else {
        setAnnotationPatch(
          change.annotation.id,
          confirmedPatch(change.annotation),
        );
      }
    },
    [markAnnotationDeleted, restoreAnnotationDeleted, setAnnotationPatch],
  );
  const rollback = useCallback(
    (change: AnnotationHistoryMutationCommand["undo"]["changes"][number]) => {
      if (change.operation.type === "restore") {
        markAnnotationDeleted(change.annotation.id);
        return;
      }
      restoreAnnotationDeleted(change.annotation.id);
      setAnnotationPatch(change.annotation.id, confirmedPatch(change.annotation));
    },
    [markAnnotationDeleted, restoreAnnotationDeleted, setAnnotationPatch],
  );
  return { applyOptimistic, rollback };
}

/**
 * Shows a step on the page ahead of its save, or takes it back off. For a press
 * that waits behind another one: the page answers at once, the save in its turn.
 */
export function useShowHistoryStep(marks: ShownMarks) {
  const { applyOptimistic, rollback } = useShownChange(marks);
  return useCallback(
    (direction: "undo" | "redo", command: AnnotationHistoryMutationCommand, back: boolean) => {
      for (const change of command[direction].changes) (back ? rollback : applyOptimistic)(change);
    },
    [applyOptimistic, rollback],
  );
}

export function useAnnotationHistoryActions({
  walkthroughId,
  setAnnotationPatch,
  markAnnotationDeleted,
  restoreAnnotationDeleted,
  onFailure,
  onSuccess,
  onReconcileRows,
  onChangedElsewhere,
  offline,
}: {
  walkthroughId: string;
  onFailure?: (reason: string) => void;
  onSuccess?: () => void;
  onReconcileRows?: (rows: readonly AnnotationMutationRow[]) => void;
  /** Someone else changed one of these marks: what is saved must be shown. */
  onChangedElsewhere?: (annotationIds: string[]) => void;
  offline?: { readonly current: OfflineReplay | null };
} & ShownMarks) {
  const { applyOptimistic, rollback } = useShownChange({
    setAnnotationPatch,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
  });
  return useCallback(
    async (
      direction: "undo" | "redo",
      command: AnnotationHistoryMutationCommand,
    ) => {
      if (command.walkthroughId !== walkthroughId) return { ok: false } as const;
      const payload = command[direction];
      // A mark drawn offline and not sent yet changes on this device alone.
      const unsent = new Map<string, AnnotationMutationRow>();
      for (const { operation } of payload.changes) {
        const row = offline?.current?.onUnsentMark(operation);
        if (row) unsent.set(row.id, row);
      }
      const changes = payload.changes.filter(({ operation }) => !unsent.has(operation.annotationId));
      for (const change of changes) applyOptimistic(change);

      let saved: readonly AnnotationMutationRow[] | null = changes.length === 0 ? [] : null;
      let reason = "Save failed.";
      if (offline && changes.some(({ operation }) => hasPendingMarkChangeFor(walkthroughId, operation.annotationId))) {
        saved = keepReplay(walkthroughId, payload.mutationId, changes);
        if (saved) offline.current?.sendKept();
      }
      if (!saved) {
        try {
          const answer = mutateSavedAnnotationsAction({
            walkthroughId,
            mutationId: payload.mutationId,
            operations: changes.map((change) => change.operation),
          });
          const result = await (offline ? throwIfNoAnswer(answer) : answer);
          if (result?.ok && Array.isArray(result.annotations) && result.annotations.length === changes.length) {
            saved = result.annotations;
          } else if (result && !result.ok && typeof result.reason === "string") {
            reason = result.reason;
          }
        } catch (error) {
          reason = "Connection interrupted.";
          if (offline && isOfflineNetworkError(error)) saved = keepReplay(walkthroughId, payload.mutationId, changes);
        }
      }
      if (!saved) {
        for (const change of changes) rollback(change);
        onFailure?.(reason);
        // It would be refused every time, and hold up the steps before it.
        if (/changed/i.test(reason)) {
          onChangedElsewhere?.(changes.map((change) => change.annotation.id));
          return { ok: false, gone: true } as const;
        }
        return { ok: false } as const;
      }

      // Rows come back in the order of the changes that were sent.
      const sent = saved.values();
      const rows = payload.changes.map(({ operation }) => unsent.get(operation.annotationId) ?? sent.next().value!);
      const renewed = renewHistoryCommand(command, direction, rows);
      for (const [index, change] of changes.entries()) {
        const record = recordForRow(change.annotation, saved[index]!);
        if (!record) continue;
        if (change.operation.type === "delete") {
          markAnnotationDeleted(record.id);
        } else {
          restoreAnnotationDeleted(record.id);
          setAnnotationPatch(record.id, confirmedPatch(record));
        }
      }
      onReconcileRows?.(rows);
      onSuccess?.();
      return { ok: true, command: renewed } as const;
    },
    [
      applyOptimistic,
      markAnnotationDeleted,
      offline,
      onChangedElsewhere,
      onFailure,
      onReconcileRows,
      onSuccess,
      restoreAnnotationDeleted,
      rollback,
      setAnnotationPatch,
      walkthroughId,
    ],
  );
}

function confirmedPatch(annotation: {
  stroke: OptimisticAnnotationPatch["stroke"];
  revision?: number;
  updated_at: string;
}): OptimisticAnnotationPatch {
  return {
    stroke: annotation.stroke,
    revision: annotation.revision,
    updated_at: annotation.updated_at,
  };
}
