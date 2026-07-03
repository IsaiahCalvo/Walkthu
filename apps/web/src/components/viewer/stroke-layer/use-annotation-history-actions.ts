"use client";

// use-annotation-history-actions.ts — the replay bridge between the pure undo
// stack and the live optimistic primitives + server actions.
//
// buildApplyAction returns one `applyAction(action)` that the stack calls for
// both undo (with the inverse) and redo (with the forward action). It drives
// EXACTLY the same optimistic state the live tools use — optimistic add /
// tombstone / geometry override — then persists through the same server
// actions, and rolls its own optimistic change back on any server failure so
// the stack can park the command (local stack and DB never diverge).

import { useCallback } from "react";
import {
  createAnnotationAction,
  deleteAnnotationAction,
  updateAnnotationAction,
  type AnnotationStroke,
} from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type {
  AnnotationHistoryAction,
} from "./annotation-history";
import type { ApplyActionResult } from "./use-undo-stack";

// A server action can REJECT (network drop, aborted fetch, auth/session error
// thrown before it returns its result union), not just resolve { ok: false }.
// An uncaught rejection here would propagate out of applyAction and skip the
// rollback below, leaving the optimistic change applied while the command sits
// on the wrong stack — local state and DB diverge. Coerce every rejection into
// the same { ok: false } the helpers already roll back on, so the stack parks
// the command instead. Mirrors the try/catch in use-stroke-transform-actions.
type ServerFailure = { ok: false; reason: string };
async function runServerAction<T extends { ok: boolean }>(
  call: () => Promise<T>,
): Promise<T | ServerFailure> {
  try {
    return await call();
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export type HistoryStatePrimitives = {
  addOptimisticAnnotation: (annotation: AnnotationRecord) => void;
  removeOptimisticAnnotation: (annotationId: string) => void;
  markAnnotationDeleted: (annotationId: string) => void;
  restoreAnnotationDeleted: (annotationId: string) => void;
  setAnnotationGeometry: (annotationId: string, stroke: AnnotationStroke) => void;
  clearAnnotationGeometry: (annotationId: string) => void;
};

// Re-create one record at its original id (id-stable restore). Optimistically
// re-adds it, then revives/inserts the row server-side. Rolls back on failure.
async function applyCreate(
  record: AnnotationRecord,
  p: HistoryStatePrimitives,
): Promise<boolean> {
  // Undo of a delete: the row is tombstoned locally. Lift the tombstone AND
  // stage the record so it renders whether it came from the server list or the
  // optimistic add map.
  p.restoreAnnotationDeleted(record.id);
  p.addOptimisticAnnotation(record);
  const result = await runServerAction(() =>
    createAnnotationAction({
      walkthroughId: record.walkthrough_id,
      floorId: record.floor_id,
      pageIndex: record.pageIndex,
      kind: record.kind,
      stroke: record.stroke as AnnotationStroke,
      clientRowId: record.id,
    }),
  );
  if (result.ok) return true;
  // Server refused the restore — undo our optimistic revival so the stroke
  // disappears again and the client matches the DB.
  p.removeOptimisticAnnotation(record.id);
  p.markAnnotationDeleted(record.id);
  console.warn("[undo:restore-failed]", {
    annotationId: record.id,
    reason: result.reason,
  });
  return false;
}

// Delete one record (undo of a create, or the delete half of a batch).
async function applyDelete(
  record: AnnotationRecord,
  p: HistoryStatePrimitives,
): Promise<boolean> {
  p.markAnnotationDeleted(record.id);
  const result = await runServerAction(() =>
    deleteAnnotationAction({ annotationId: record.id }),
  );
  if (result.ok) return true;
  p.restoreAnnotationDeleted(record.id);
  console.warn("[undo:delete-failed]", {
    annotationId: record.id,
    reason: result.reason,
  });
  return false;
}

// Revert one record's geometry (undo/redo of a transform). `before` is the
// state to leave live; the override persists through updateAnnotationAction.
async function applyUpdate(
  before: AnnotationRecord,
  after: AnnotationRecord,
  p: HistoryStatePrimitives,
): Promise<boolean> {
  const target = after.stroke as AnnotationStroke;
  p.setAnnotationGeometry(after.id, target);
  const result = await runServerAction(() =>
    updateAnnotationAction({
      annotationId: after.id,
      stroke: target,
    }),
  );
  if (result.ok) return true;
  // Roll back to the geometry that was live before this replay.
  p.setAnnotationGeometry(before.id, before.stroke as AnnotationStroke);
  console.warn("[undo:update-failed]", {
    annotationId: after.id,
    reason: result.reason,
  });
  return false;
}

export function useAnnotationHistoryApply(p: HistoryStatePrimitives) {
  return useCallback(
    async (action: AnnotationHistoryAction): Promise<ApplyActionResult> => {
      switch (action.type) {
        case "create":
          return { ok: await applyCreate(action.record, p) };
        case "delete":
          return { ok: await applyDelete(action.record, p) };
        case "update":
          return {
            ok: await applyUpdate(action.before, action.after, p),
          };
        case "batch": {
          // Erase sweeps / multi-delete / multi-transform replay as a group:
          // recreate every `added` row, delete every `removed` row, and revert
          // every `updated` member. All members share one undo. Any member's
          // server failure fails the batch result so the stack parks the whole
          // command for retry, and each failed sub-op already rolled its own
          // optimistic change back. Members that SUCCEEDED stay applied (their
          // DB write landed) — re-applying the parked batch is safe because
          // every sub-op is idempotent: applyCreate treats an already-live row
          // as success (see createAnnotationAction), delete of an already-
          // tombstoned row is a no-op, and update re-writes the same geometry.
          // So a partially-failed batch converges on retry instead of looping
          // on primary-key collisions (audit §5.6).
          const results = await Promise.all(
            action.members.flatMap((member) =>
              "updated" in member
                ? [applyUpdate(member.updated.before, member.updated.after, p)]
                : [
                    ...member.added.map((r) => applyCreate(r, p)),
                    ...member.removed.map((r) => applyDelete(r, p)),
                  ],
            ),
          );
          return { ok: results.every(Boolean) };
        }
      }
    },
    [p],
  );
}
