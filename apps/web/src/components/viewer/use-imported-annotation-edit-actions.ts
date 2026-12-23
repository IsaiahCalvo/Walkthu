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
  ImportedPdfHistoryEdit,
} from "./pdf-imported-annotation-overlay-edit-context";
import { useViewerHistory } from "./viewer-history";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";

export type ImportedAnnotationEditSaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "error";

export type ImportedAnnotationChange = {
  before: PdfImportedAnnotation;
  after: PdfImportedAnnotation;
};

type PendingItem = {
  proposal: ImportedPdfAnnotationEditProposal;
  before: PdfImportedAnnotation;
  /** The pre-edit state as a proposal, for the undo step. */
  beforeProposal: ImportedPdfAnnotationEditProposal;
};

type PendingEdit = {
  mutationId: string;
  items: PendingItem[];
  /** The Undo step it belongs to, when marks of other kinds changed with it. */
  groupId: string | null;
};

function historySideEdits(items: readonly PendingItem[], side: "undo" | "redo", revisionOf: (sourceId: string) => number): ImportedPdfHistoryEdit[] {
  return items.map(({ proposal, beforeProposal }) => {
    const { box, copyOrigin, copySourceId, hidden, rotationDeg, sourceId } = side === "undo" ? beforeProposal : proposal;
    const style = side === "redo"
      ? proposal.style ?? {}
      : proposal.style?.locked && !beforeProposal.style?.locked
        ? { ...beforeProposal.style, locked: false }
        : beforeProposal.style ?? {};
    return {
      sourceId,
      ...(copyOrigin ? { copyOrigin } : {}),
      ...(copySourceId ? { copySourceId } : {}),
      box,
      rotationDeg,
      hidden,
      ...(proposal.style || beforeProposal.style ? { style } : {}),
      expectedRevision: side === "undo" ? revisionOf(sourceId) : proposal.expectedRevision,
    };
  });
}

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
  const inFlightRef = useRef<Promise<unknown> | null>(null);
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

  const save = useCallback(
    async (pending: PendingEdit): Promise<ImportedPdfHistoryCommand | null> => {
      if (!scope) return null;
      const rollBack = () => pending.items.forEach(({ before }) => rollbackAnnotation(before));
      const fail = (reason: string, retryable: boolean) => {
        setStatus("error");
        setMessage(reason);
        setCanRetry(retryable);
        return null;
      };
      setStatus("saving");
      setMessage(null);
      setCanRetry(false);
      const scopeIdentity = {
        walkthroughId: scope.walkthroughId,
        floorId: scope.floorId,
        assetId: scope.assetId,
        sourceAssetId: scope.sourceAssetId,
        pageIndex: scope.pageIndex,
      };
      try {
        const result = await commitImportedPdfAnnotationEditsAction({
          ...scopeIdentity,
          mutationId: pending.mutationId,
          edits: pending.items.map(({ proposal }) => proposal),
        });
        if (!result.ok) {
          if ("conflict" in result && result.conflict) {
            pendingRef.current = null;
            for (const { before, proposal } of pending.items) {
              const current = result.currentEdits.find(
                (candidate) => candidate.sourceId === proposal.sourceId,
              );
              if (current?.present) {
                const authoritative = parsePersistedImportedPdfAnnotationEdit(
                  current.edit,
                );
                if (authoritative && authoritative.revision === current.revision) {
                  applyAuthoritativeEdits([authoritative]);
                } else {
                  rollbackAnnotation(before);
                }
              } else if (current?.present === false && current.revision === 0) {
                rollbackAnnotation(restoreImportedPdfAnnotationSource(before));
                scope.recordAuthoritativeEditAbsence?.(proposal.sourceId);
              } else {
                rollbackAnnotation(before);
              }
            }
            return fail(result.reason, false);
          }
          rollBack();
          return fail(result.reason, true);
        }
        const saved = result.edits.map(parsePersistedImportedPdfAnnotationEdit);
        const authoritative = pending.items.flatMap(
          ({ proposal }) => saved.find((edit) => edit?.sourceId === proposal.sourceId) ?? [],
        );
        if (saved.length !== pending.items.length || authoritative.length !== pending.items.length) {
          rollBack();
          return fail("Could not confirm imported PDF edits. Try again.", true);
        }
        pending.items.forEach(({ proposal }, index) =>
          scope.recordLocalRevision?.(proposal.sourceId, proposal.expectedRevision, authoritative[index]!.revision));
        applyAuthoritativeEdits(authoritative);
        const revisionOf = (sourceId: string) => authoritative.find((edit) => edit.sourceId === sourceId)!.revision;
        pendingRef.current = null;
        setCanRetry(false);
        setStatus("saved");
        return {
          walkthroughId: scope.walkthroughId,
          undo: { scope: scopeIdentity, edits: historySideEdits(pending.items, "undo", revisionOf) },
          redo: { scope: scopeIdentity, edits: historySideEdits(pending.items, "redo", revisionOf) },
        };
      } catch {
        rollBack();
        return fail("Could not save imported PDF edits. Try again.", true);
      }
    },
    [applyAuthoritativeEdits, rollbackAnnotation, scope],
  );
  const perform = useCallback(
    async (pending: PendingEdit) => {
      if (inFlightRef.current) return null;
      const saving = save(pending);
      inFlightRef.current = saving;
      try {
        return await saving;
      } finally {
        inFlightRef.current = null;
      }
    },
    [save],
  );

  /** Saves every change in one go. The caller records the Undo step it resolves with. */
  const commitEdits = useCallback(
    async (changes: readonly ImportedAnnotationChange[], groupId: string | null = null) => {
      const refuse = (reason: string | null) => {
        for (const { before } of changes) rollbackAnnotation(before);
        if (reason !== null) {
          setStatus("error");
          setMessage(reason);
          setCanRetry(false);
        }
        return null;
      };
      if (inFlightRef.current) return refuse(null);
      if (
        !scope ||
        isReadonly ||
        !activeViewer.isActive ||
        activeViewer.walkthroughId !== scope.walkthroughId
      ) {
        return refuse("Imported PDF edits are unavailable in this viewer.");
      }
      const items: PendingItem[] = [];
      for (const { before, after } of changes) {
        const proposal = importedPdfAnnotationProposal(after, pageWidth, pageHeight);
        if (before.style && !after.style) proposal.style = {};
        const validationError = validateImportedPdfAnnotationEditProposal(proposal);
        if (validationError) return refuse(validationError);
        items.push({
          proposal,
          before,
          beforeProposal: importedPdfAnnotationProposal(before, pageWidth, pageHeight),
        });
      }
      const pending = { mutationId: globalThis.crypto.randomUUID(), items, groupId };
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

  const commitEdit = useCallback(
    async (change: ImportedAnnotationChange) => {
      const command = await commitEdits([change]);
      if (command) commitHistory("importedPdf", command);
      return command !== null;
    },
    [commitEdits, commitHistory],
  );

  const retry = useCallback(async () => {
    const pending = pendingRef.current;
    const command = pending ? await perform(pending) : null;
    if (command) commitHistory("importedPdf", command, { groupId: pending!.groupId });
    return command !== null;
  }, [commitHistory, perform]);

  /** The save now on its way, so the next one can wait for it. */
  const inFlight = useCallback(() => inFlightRef.current, []);

  return {
    status,
    message,
    commitEdit,
    commitEdits,
    inFlight,
    retry,
    canRetry,
  };
}
