"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeTranscriptCues, type TranscriptCue } from "@walkthrough/shared";
import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "@/app/actions/transcript-actions";
import type { TranscriptRecord } from "@/lib/walkthroughs";

export type TranscriptEditStatus = "idle" | "saved" | "saved_for_future";

const TRANSCRIPT_SAVE_NETWORK_ERROR = "Couldn't save, check your connection.";

type TranscriptEditSavedPayload = {
  transcript: TranscriptRecord;
  cues: TranscriptCue[];
  text: string;
  revision: number;
  storagePath: string;
  updatedAt: string;
};

type UseGlobalWorkspaceTranscriptEditArgs = {
  walkthroughId: string;
  resetKey: string;
  visibleTranscriptRecord: TranscriptRecord | null;
  visibleTranscriptCues: TranscriptCue[];
  onTranscriptSaved: (payload: TranscriptEditSavedPayload) => void;
};

export function useGlobalWorkspaceTranscriptEdit({
  walkthroughId,
  resetKey,
  visibleTranscriptRecord,
  visibleTranscriptCues,
  onTranscriptSaved,
}: UseGlobalWorkspaceTranscriptEditArgs) {
  const [editingTranscriptId, setEditingTranscriptId] = useState<string | null>(null);
  const [editableCues, setEditableCues] = useState<TranscriptCue[]>([]);
  const [transcriptEditError, setTranscriptEditError] = useState<string | null>(null);
  const [transcriptEditCanRetry, setTranscriptEditCanRetry] = useState(false);
  const [transcriptEditStatus, setTranscriptEditStatus] =
    useState<TranscriptEditStatus>("idle");
  const [saveCorrectionsForFuture, setSaveCorrectionsForFuture] =
    useState(false);
  const [savingTranscript, setSavingTranscript] = useState(false);
  const savingRef = useRef(false);
  const saveGenerationRef = useRef(0);
  const prevResetKeyRef = useRef(resetKey);
  const retryingFailedSaveRef = useRef(false);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    queueMicrotask(() => {
      setEditingTranscriptId(null);
      setEditableCues([]);
      setTranscriptEditError(null);
      setTranscriptEditCanRetry(false);
      setTranscriptEditStatus("idle");
      setSaveCorrectionsForFuture(false);
      setSavingTranscript(false);
    });
  }, [resetKey]);

  function startTranscriptEdit() {
    if (!visibleTranscriptRecord || visibleTranscriptCues.length === 0) return;
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    setSavingTranscript(false);
    setTranscriptEditError(null);
    setTranscriptEditCanRetry(false);
    setTranscriptEditStatus("idle");
    setEditingTranscriptId(visibleTranscriptRecord.id);
    setEditableCues(visibleTranscriptCues);
    setSaveCorrectionsForFuture(false);
  }

  function cancelTranscriptEdit() {
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    setSavingTranscript(false);
    setEditingTranscriptId(null);
    setEditableCues([]);
    setTranscriptEditError(null);
    setTranscriptEditCanRetry(false);
    setTranscriptEditStatus("idle");
    setSaveCorrectionsForFuture(false);
  }

  function saveTranscriptEdit() {
    if (
      savingRef.current ||
      !visibleTranscriptRecord ||
      editingTranscriptId !== visibleTranscriptRecord.id
    ) {
      return;
    }
    const normalized = normalizeTranscriptCues(editableCues);
    if (normalized.length === 0) {
      setTranscriptEditError("Transcript cannot be blank.");
      setTranscriptEditCanRetry(false);
      return;
    }
    const generation = saveGenerationRef.current;
    const isRetry = retryingFailedSaveRef.current;
    savingRef.current = true;
    setSavingTranscript(true);
    setTranscriptEditError(null);
    setTranscriptEditCanRetry(false);
    void (async () => {
      try {
        const action = saveCorrectionsForFuture
          ? saveTranscriptCorrectionsForFutureAction
          : updateTranscriptCuesAction;
        const result = await action({
          walkthroughId,
          transcriptId: visibleTranscriptRecord.id,
          expectedRevision: visibleTranscriptRecord.ai?.revision ?? 1,
          cues: normalized,
          ...(isRetry ? { isRetry: true } : {}),
        });
        if (saveGenerationRef.current !== generation) {
          return;
        }
        savingRef.current = false;
        setSavingTranscript(false);
        retryingFailedSaveRef.current = false;
        if (!result.ok) {
          setTranscriptEditError(result.reason);
          setTranscriptEditCanRetry(!("canRetry" in result) || result.canRetry !== false);
          return;
        }
        onTranscriptSaved({
          transcript: visibleTranscriptRecord,
          cues: normalized,
          text: result.text,
          revision: result.revision,
          storagePath: result.storagePath,
          updatedAt: result.updatedAt,
        });
        setEditingTranscriptId(null);
        setEditableCues([]);
        setTranscriptEditCanRetry(false);
        setTranscriptEditStatus(
          saveCorrectionsForFuture ? "saved_for_future" : "saved",
        );
        setSaveCorrectionsForFuture(false);
      } catch {
        if (saveGenerationRef.current !== generation) {
          return;
        }
        savingRef.current = false;
        setSavingTranscript(false);
        retryingFailedSaveRef.current = true;
        // Keep the draft open so a network drop does not crash into the viewer error boundary.
        setTranscriptEditError(TRANSCRIPT_SAVE_NETWORK_ERROR);
        setTranscriptEditCanRetry(true);
      }
    })();
  }

  return {
    editableCues,
    editingTranscriptId,
    saveCorrectionsForFuture,
    savingTranscript,
    transcriptEditCanRetry,
    transcriptEditError,
    transcriptEditStatus,
    onCancelTranscriptEdit: cancelTranscriptEdit,
    onSaveTranscriptEdit: saveTranscriptEdit,
    onSaveCorrectionsForFutureChange: () => {
      if (visibleTranscriptRecord?.kind !== "cleaned") return;
      setSaveCorrectionsForFuture((current) => !current);
    },
    onStartTranscriptEdit: startTranscriptEdit,
    onTranscriptCuesChange: (next: TranscriptCue[]) => {
      setEditableCues(next);
      setTranscriptEditStatus("idle");
    },
  };
}
