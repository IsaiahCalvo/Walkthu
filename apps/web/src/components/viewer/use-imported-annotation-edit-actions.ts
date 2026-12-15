"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { commitImportedPdfAnnotationEditsAction } from "@/lib/device-walkthrough/imported-edit-saves";
import {
  parsePersistedImportedPdfAnnotationEdit,
  validateImportedPdfAnnotationEditProposal,
  type ImportedPdfAnnotationEditProposal,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  importedPdfAnnotationProposal,
  restoreImportedPdfAnnotationSource,
} from "./pdf-imported-annotation-edits";
import type {
  ImportedPdfAnnotationEditPageScope,
  ImportedPdfHistoryCommand,
} from "./pdf-imported-annotation-overlay-edit-context";
import { useViewerHistory } from "./viewer-history";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";

export type ImportedAnnotationEditSaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "error";

type PendingEdit = {
  mutationId: string;
  proposal: ImportedPdfAnnotationEditProposal;
  before: PdfImportedAnnotation;
  /** The pre-edit state as a proposal, for the undo step. */
  beforeProposal: ImportedPdfAnnotationEditProposal;
};

export function useImportedAnnotationEditActions({
  scope,
  pageWidth,
  pageHeight,
  rollbackAnnotation,
  applyPersistedEdits,
}: {
  scope: ImportedPdfAnnotationEditPageScope | null;
  pageWidth: number;
  pageHeight: number;
  rollbackAnnotation: (annotation: PdfImportedAnnotation) => void;
  applyPersistedEdits: (
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
}) {
  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const [status, setStatus] = useState<ImportedAnnotationEditSaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const pendingRef = useRef<PendingEdit | null>(null);
  const inFlightRef = useRef(false);
  const { commit: commitHistory } = useViewerHistory();
  // Undo/redo replays land here while this page is on screen.
  const registerEditApplier = scope?.registerEditApplier;
  useEffect(
    () => registerEditApplier?.(applyPersistedEdits),
    [applyPersistedEdits, registerEditApplier],
  );
  const applyAuthoritativeEdits = useCallback(
    (edits: readonly PersistedImportedPdfAnnotationEdit[]) => {
      applyPersistedEdits(edits);
      scope?.recordAuthoritativeEdits?.(edits);
    },
    [applyPersistedEdits, scope],
  );

  const perform = useCallback(
    async (pending: PendingEdit) => {
      if (!scope || inFlightRef.current) return false;
      inFlightRef.current = true;
      setStatus("saving");
      setMessage(null);
      setCanRetry(false);
      try {
        const result = await commitImportedPdfAnnotationEditsAction({
          walkthroughId: scope.walkthroughId,
          floorId: scope.floorId,
          assetId: scope.assetId,
          sourceAssetId: scope.sourceAssetId,
          pageIndex: scope.pageIndex,
          mutationId: pending.mutationId,
          edits: [pending.proposal],
        });
        if (!result.ok) {
          if ("conflict" in result && result.conflict) {
            const current = result.currentEdits.find(
              (candidate) => candidate.sourceId === pending.proposal.sourceId,
            );
            pendingRef.current = null;
            setCanRetry(false);
            if (current?.present) {
              const authoritative = parsePersistedImportedPdfAnnotationEdit(
                current.edit,
              );
              if (authoritative && authoritative.revision === current.revision) {
                applyAuthoritativeEdits([authoritative]);
              } else {
                rollbackAnnotation(pending.before);
              }
            } else if (current?.present === false && current.revision === 0) {
              rollbackAnnotation(
                restoreImportedPdfAnnotationSource(pending.before),
              );
              scope.recordAuthoritativeEditAbsence?.(
                pending.proposal.sourceId,
              );
            } else {
              rollbackAnnotation(pending.before);
            }
            setStatus("error");
            setMessage(result.reason);
            return false;
          }
          rollbackAnnotation(pending.before);
          setStatus("error");
          setMessage(result.reason);
          setCanRetry(true);
          return false;
        }
        const authoritative = result.edits.map(
          parsePersistedImportedPdfAnnotationEdit,
        );
        if (
          authoritative.length !== 1 ||
          !authoritative[0] ||
          authoritative[0].sourceId !== pending.proposal.sourceId
        ) {
          rollbackAnnotation(pending.before);
          setStatus("error");
          setMessage("Could not confirm imported PDF edits. Try again.");
          setCanRetry(true);
          return false;
        }
        scope.recordLocalRevision?.(pending.proposal.sourceId, pending.proposal.expectedRevision, authoritative[0].revision);
        applyAuthoritativeEdits([authoritative[0]]);
        const scopeIdentity = {
          walkthroughId: scope.walkthroughId,
          floorId: scope.floorId,
          assetId: scope.assetId,
          sourceAssetId: scope.sourceAssetId,
          pageIndex: scope.pageIndex,
        };
        const historyCommand: ImportedPdfHistoryCommand = {
          walkthroughId: scope.walkthroughId,
          undo: {
            scope: scopeIdentity,
            sourceId: pending.beforeProposal.sourceId, ...(pending.beforeProposal.copyOrigin ? { copyOrigin: pending.beforeProposal.copyOrigin } : {}), ...(pending.beforeProposal.copySourceId ? { copySourceId: pending.beforeProposal.copySourceId } : {}),
            box: pending.beforeProposal.box,
            rotationDeg: pending.beforeProposal.rotationDeg,
            hidden: pending.beforeProposal.hidden,
            ...(pending.proposal.style || pending.beforeProposal.style ? { style: pending.proposal.style?.locked && !pending.beforeProposal.style?.locked ? {...pending.beforeProposal.style, locked: false} : pending.beforeProposal.style ?? {} } : {}),
            expectedRevision: authoritative[0].revision,
          },
          redo: {
            scope: scopeIdentity,
            sourceId: pending.proposal.sourceId, ...(pending.proposal.copyOrigin ? { copyOrigin: pending.proposal.copyOrigin } : {}), ...(pending.proposal.copySourceId ? { copySourceId: pending.proposal.copySourceId } : {}),
            box: pending.proposal.box,
            rotationDeg: pending.proposal.rotationDeg,
            hidden: pending.proposal.hidden,
            ...(pending.proposal.style || pending.beforeProposal.style ? { style: pending.proposal.style ?? {} } : {}),
            expectedRevision: pending.proposal.expectedRevision,
          },
        };
        commitHistory("importedPdf", historyCommand);
        pendingRef.current = null;
        setCanRetry(false);
        setStatus("saved");
        return true;
      } catch {
        rollbackAnnotation(pending.before);
        setStatus("error");
        setMessage("Could not save imported PDF edits. Try again.");
        setCanRetry(true);
        return false;
      } finally {
        inFlightRef.current = false;
      }
    },
    [applyAuthoritativeEdits, commitHistory, rollbackAnnotation, scope],
  );

  const commitEdit = useCallback(
    async ({
      before,
      after,
    }: {
      before: PdfImportedAnnotation;
      after: PdfImportedAnnotation;
    }) => {
      if (inFlightRef.current) {
        rollbackAnnotation(before);
        return false;
      }
      if (
        !scope ||
        isReadonly ||
        !activeViewer.isActive ||
        activeViewer.walkthroughId !== scope.walkthroughId
      ) {
        rollbackAnnotation(before);
        setStatus("error");
        setMessage("Imported PDF edits are unavailable in this viewer.");
        setCanRetry(false);
        return false;
      }
      const proposal = importedPdfAnnotationProposal(after, pageWidth, pageHeight);
      if (before.style && !after.style) proposal.style = {};
      const validationError = validateImportedPdfAnnotationEditProposal(proposal);
      if (validationError) {
        rollbackAnnotation(before);
        setStatus("error");
        setMessage(validationError);
        setCanRetry(false);
        return false;
      }
      const pending = {
        mutationId: globalThis.crypto.randomUUID(),
        proposal,
        before,
        beforeProposal: importedPdfAnnotationProposal(
          before,
          pageWidth,
          pageHeight,
        ),
      };
      pendingRef.current = pending;
      return perform(pending);
    },
    [
      activeViewer.isActive,
      activeViewer.walkthroughId,
      isReadonly,
      pageHeight,
      pageWidth,
      perform,
      rollbackAnnotation,
      scope,
    ],
  );

  const retry = useCallback(() => {
    const pending = pendingRef.current;
    return pending ? perform(pending) : Promise.resolve(false);
  }, [perform]);

  return {
    status,
    message,
    commitEdit,
    retry,
    canRetry,
  };
}
