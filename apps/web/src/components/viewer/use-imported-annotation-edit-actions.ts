"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { commitImportedPdfAnnotationEditsAction } from "@/app/actions/imported-pdf-annotation-actions";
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
import type { ImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";
import {importedHistoryScope,onImportedHistoryEdits,publishImportedHistory} from "./imported-annotation-history-bridge";
import {pageAnnotationGate} from "./page-history-bridge";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";

export type ImportedAnnotationEditSaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "error";

type PendingEdit = {
  mutationId: string;
  changes: {proposal: ImportedPdfAnnotationEditProposal; before: PdfImportedAnnotation}[];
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
  const applyAuthoritativeEdits = useCallback(
    (edits: readonly PersistedImportedPdfAnnotationEdit[]) => {
      applyPersistedEdits(edits);
      scope?.recordAuthoritativeEdits?.(edits);
    },
    [applyPersistedEdits, scope],
  );

  useEffect(()=>scope?onImportedHistoryEdits(scope,applyAuthoritativeEdits):undefined,[scope,applyAuthoritativeEdits]);

  const perform = useCallback(
    async (pending: PendingEdit) => {
      if (!scope || inFlightRef.current) return false;
      const gate=pageAnnotationGate(scope.walkthroughId);
      if(gate && !gate.tryAcquire()){pending.changes.forEach(change=>rollbackAnnotation(change.before));return false;}
      let gateHeld=Boolean(gate);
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
          edits: pending.changes.map(change=>change.proposal),
        });
        if (!result.ok) {
          if ("conflict" in result && result.conflict) {
            pendingRef.current = null;
            setCanRetry(false);
            for (const change of pending.changes) {
              const current = result.currentEdits.find(candidate => candidate.sourceId === change.proposal.sourceId);
              const authoritative = current?.present ? parsePersistedImportedPdfAnnotationEdit(current.edit) : null;
              if (authoritative && authoritative.revision === current?.revision) applyAuthoritativeEdits([authoritative]);
              else if (current?.present === false && current.revision === 0) {
                rollbackAnnotation(restoreImportedPdfAnnotationSource(change.before));
                scope.recordAuthoritativeEditAbsence?.(change.proposal.sourceId);
              } else rollbackAnnotation(change.before);
            }
            setStatus("error");
            setMessage(result.reason);
            return false;
          }
          pending.changes.forEach(change=>rollbackAnnotation(change.before));
          setStatus("error");
          setMessage(result.reason);
          setCanRetry(true);
          return false;
        }
        const authoritative = result.edits.map(
          parsePersistedImportedPdfAnnotationEdit,
        );
        if (
          authoritative.length !== pending.changes.length ||
          pending.changes.some(change=>!authoritative.some(edit=>edit?.sourceId===change.proposal.sourceId))
        ) {
          pending.changes.forEach(change=>rollbackAnnotation(change.before));
          setStatus("error");
          setMessage("Could not confirm imported PDF edits. Try again.");
          setCanRetry(true);
          return false;
        }
        applyAuthoritativeEdits(authoritative as PersistedImportedPdfAnnotationEdit[]);
        pendingRef.current = null;
        setCanRetry(false);
        setStatus("saved");
        const historyScope=importedHistoryScope(scope);
        const edits=authoritative as PersistedImportedPdfAnnotationEdit[];
        const revisions=new Map(edits.map(edit=>[edit.sourceId,edit.revision]));
        const before=pending.changes.map(change=>({...importedPdfAnnotationProposal(change.before,pageWidth,pageHeight),expectedRevision:revisions.get(change.proposal.sourceId)!}));
        const after=edits.map(edit=>({sourceId:edit.sourceId,box:edit.box,rotationDeg:edit.rotationDeg,hidden:edit.hidden,...(edit.style?{style:edit.style}:{}),...(edit.copySourceId?{copySourceId:edit.copySourceId}:{}),...(edit.copyOrigin?{copyOrigin:edit.copyOrigin}:{}),expectedRevision:edit.revision}));
        if(gateHeld){gate!.release();gateHeld=false;}
        publishImportedHistory({walkthroughId:scope.walkthroughId,
          undo:{mutationId:crypto.randomUUID(),changes:[],importedEdits:{scope:historyScope,edits:before}},
          redo:{mutationId:crypto.randomUUID(),changes:[],importedEdits:{scope:historyScope,edits:after}}},pending.changes.map(change=>change.proposal));
        return true;
      } catch {
        pending.changes.forEach(change=>rollbackAnnotation(change.before));
        setStatus("error");
        setMessage("Could not save imported PDF edits. Try again.");
        setCanRetry(true);
        return false;
      } finally {
        if(gateHeld)gate!.release();
        inFlightRef.current = false;
      }
    },
    [applyAuthoritativeEdits, rollbackAnnotation, scope,pageWidth,pageHeight],
  );

  const commitEdits = useCallback(
    async (changes: {before:PdfImportedAnnotation;after:PdfImportedAnnotation}[]) => {
      if (!changes.length) return false;
      const rollback = () => changes.forEach(change=>rollbackAnnotation(change.before));
      if (inFlightRef.current) { rollback(); return false; }
      if (!scope || isReadonly || !activeViewer.isActive || activeViewer.walkthroughId !== scope.walkthroughId) {
        rollback(); setStatus("error"); setMessage("Imported PDF edits are unavailable in this viewer."); setCanRetry(false); return false;
      }
      const prepared=changes.map(change=>({before:change.before,proposal:importedPdfAnnotationProposal(change.after,pageWidth,pageHeight)}));
      const validationError=prepared.map(change=>validateImportedPdfAnnotationEditProposal(change.proposal)).find(Boolean);
      if(validationError){rollback();setStatus("error");setMessage(validationError);setCanRetry(false);return false;}
      const pending={mutationId:globalThis.crypto.randomUUID(),changes:prepared};
      pendingRef.current=pending;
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

  const commitEdit=useCallback((change:{before:PdfImportedAnnotation;after:PdfImportedAnnotation})=>commitEdits([change]),[commitEdits]);

  const retry = useCallback(() => {
    const pending = pendingRef.current;
    return pending ? perform(pending) : Promise.resolve(false);
  }, [perform]);

  return {
    status,
    message,
    commitEdit,
    commitEdits,
    retry,
    canRetry,
  };
}
