"use client";

// Persistence for committed imported-PDF-annotation edits. Each edit applies
// optimistically, then saves through saveImportedAnnotationEditAction
// (owner-scoped RLS, strict payload validation). A failed save rolls that one
// annotation back to its pre-commit geometry without disturbing the batch —
// same contract as use-stroke-transform-actions.

import { useCallback } from "react";
import { saveImportedAnnotationEditAction } from "@/app/actions/annotation-actions";
import type { ImportedAnnotationEdit } from "./pdf-imported-annotation-edits";

export type ImportedAnnotationEditUpdate = {
  edit: ImportedAnnotationEdit;
  /** Geometry in effect before this commit — re-applied on save failure. */
  previous: ImportedAnnotationEdit;
};

export function useImportedAnnotationEditActions({
  walkthroughId,
  floorId,
  pageIndex,
  applyEditsLocal,
}: {
  /** Undefined disables persistence (tests, share mode) — edits stay local. */
  walkthroughId?: string;
  floorId: string;
  pageIndex: number;
  applyEditsLocal: (edits: ImportedAnnotationEdit[]) => void;
}) {
  const handleEditsCommitted = useCallback(
    async (updates: ImportedAnnotationEditUpdate[]) => {
      if (updates.length === 0) return;

      applyEditsLocal(updates.map((update) => update.edit));
      console.log("[pdf:annotations:edit-commit]", {
        floorId,
        pageIndex,
        edits: updates.length,
        hidden: updates.filter((update) => update.edit.hidden).length,
      });
      if (!walkthroughId) return;

      // A thrown action (network drop) must roll back exactly like an
      // { ok: false } result — see use-stroke-transform-actions for why.
      const results = await Promise.all(
        updates.map(async (update) => {
          try {
            return {
              update,
              result: await saveImportedAnnotationEditAction({
                walkthroughId,
                floorId,
                pageIndex,
                edit: update.edit,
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
        applyEditsLocal([update.previous]);
        console.warn("[pdf:annotations:edit-failed]", {
          sourceId: update.edit.sourceId,
          reason: result.reason,
        });
      }
    },
    [applyEditsLocal, floorId, pageIndex, walkthroughId],
  );

  return { handleEditsCommitted };
}
