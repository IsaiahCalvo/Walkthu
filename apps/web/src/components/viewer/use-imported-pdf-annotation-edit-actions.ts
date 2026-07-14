"use client";

import { useCallback, useRef, useState } from "react";
import { commitImportedPdfAnnotationEditsAction } from "@/app/actions/imported-pdf-annotation-actions";
import {
  importedPdfAnnotationProposal,
  type PersistedImportedPdfAnnotationEdit,
} from "./pdf-imported-annotation-edits";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";

type EditAttempt = {
  mutationId: string;
  before: PdfImportedAnnotation;
  after: PdfImportedAnnotation;
};

export type ImportedPdfAnnotationSaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "error";

function createMutationId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

export function useImportedPdfAnnotationEditActions({
  walkthroughId,
  floorId,
  assetId,
  pageIndex,
  pageWidth,
  pageHeight,
  rollbackAnnotation,
  applyPersistedEdits,
}: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  pageIndex: number;
  pageWidth: number;
  pageHeight: number;
  rollbackAnnotation: (annotation: PdfImportedAnnotation) => void;
  applyPersistedEdits: (
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
}) {
  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const [status, setStatus] = useState<ImportedPdfAnnotationSaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const failedAttemptRef = useRef<EditAttempt | null>(null);

  const canPersist =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;

  const runAttempt = useCallback(
    async (attempt: EditAttempt) => {
      if (
        !canPersist ||
        !Number.isFinite(pageWidth) ||
        pageWidth <= 0 ||
        !Number.isFinite(pageHeight) ||
        pageHeight <= 0 ||
        attempt.before.id !== attempt.after.id
      ) {
        rollbackAnnotation(attempt.before);
        failedAttemptRef.current = null;
        setCanRetry(false);
        setStatus("error");
        setMessage("Imported PDF edits are unavailable in this viewer.");
        return false;
      }

      setStatus("saving");
      setCanRetry(false);
      setMessage("Saving imported PDF edit…");
      let result: Awaited<
        ReturnType<typeof commitImportedPdfAnnotationEditsAction>
      >;
      try {
        result = await commitImportedPdfAnnotationEditsAction({
          walkthroughId,
          floorId,
          assetId,
          pageIndex,
          mutationId: attempt.mutationId,
          edits: [
            importedPdfAnnotationProposal(
              attempt.after,
              pageWidth,
              pageHeight,
            ),
          ],
        });
      } catch {
        result = {
          ok: false,
          reason: "Could not save imported PDF edits.",
        };
      }

      if (result.ok) {
        applyPersistedEdits(result.edits);
        failedAttemptRef.current = null;
        setCanRetry(false);
        setStatus("saved");
        setMessage(result.idempotent ? "Edit already saved." : "Edit saved.");
        return true;
      }

      rollbackAnnotation(attempt.before);
      if ("conflict" in result && result.conflict) {
        applyPersistedEdits(result.currentEdits);
        failedAttemptRef.current = null;
        setCanRetry(false);
      } else {
        failedAttemptRef.current = attempt;
        setCanRetry(true);
      }
      setStatus("error");
      setMessage(result.reason);
      return false;
    },
    [
      applyPersistedEdits,
      assetId,
      canPersist,
      floorId,
      pageHeight,
      pageIndex,
      pageWidth,
      rollbackAnnotation,
      walkthroughId,
    ],
  );

  const commitEdit = useCallback(
    async ({
      before,
      after,
    }: {
      before: PdfImportedAnnotation;
      after: PdfImportedAnnotation;
    }) => {
      const attempt = { mutationId: createMutationId(), before, after };
      failedAttemptRef.current = null;
      setCanRetry(false);
      return runAttempt(attempt);
    },
    [runAttempt],
  );

  const retry = useCallback(async () => {
    const attempt = failedAttemptRef.current;
    if (!attempt) return false;
    return runAttempt(attempt);
  }, [runAttempt]);

  return {
    status,
    message,
    canRetry,
    commitEdit,
    retry,
  };
}
