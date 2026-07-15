"use client";

import { useEffect, useState, useTransition } from "react";
import { normalizeTranscriptCues, type TranscriptCue } from "@walkthrough/shared";
import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "@/app/actions/transcript-actions";
import type { TranscriptRecord } from "@/lib/walkthroughs";

export type TranscriptEditStatus = "idle" | "saved" | "saved_for_future";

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
  const [transcriptEditStatus, setTranscriptEditStatus] =
    useState<TranscriptEditStatus>("idle");
  const [saveCorrectionsForFuture, setSaveCorrectionsForFuture] =
    useState(false);
  const [savingTranscript, startTranscriptSave] = useTransition();

  useEffect(() => {
    queueMicrotask(() => {
      setEditingTranscriptId(null);
      setEditableCues([]);
      setTranscriptEditError(null);
      setTranscriptEditStatus("idle");
      setSaveCorrectionsForFuture(false);
    });
  }, [resetKey]);

  function startTranscriptEdit() {
    if (!visibleTranscriptRecord || visibleTranscriptCues.length === 0) return;
    setTranscriptEditError(null);
    setTranscriptEditStatus("idle");
    setEditingTranscriptId(visibleTranscriptRecord.id);
    setEditableCues(visibleTranscriptCues);
    setSaveCorrectionsForFuture(false);
  }

  function cancelTranscriptEdit() {
    setEditingTranscriptId(null);
    setEditableCues([]);
    setTranscriptEditError(null);
    setTranscriptEditStatus("idle");
    setSaveCorrectionsForFuture(false);
  }

  function saveTranscriptEdit() {
    if (!visibleTranscriptRecord || editingTranscriptId !== visibleTranscriptRecord.id) {
      return;
    }
    const normalized = normalizeTranscriptCues(editableCues);
    if (normalized.length === 0) {
      setTranscriptEditError("Transcript cannot be blank.");
      return;
    }
    setTranscriptEditError(null);
    startTranscriptSave(async () => {
      const action = saveCorrectionsForFuture
        ? saveTranscriptCorrectionsForFutureAction
        : updateTranscriptCuesAction;
      const result = await action({
        walkthroughId,
        transcriptId: visibleTranscriptRecord.id,
        expectedRevision: visibleTranscriptRecord.ai?.revision ?? 1,
        cues: normalized,
      });
      if (!result.ok) {
        setTranscriptEditError(result.reason);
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
      setTranscriptEditStatus(
        saveCorrectionsForFuture ? "saved_for_future" : "saved",
      );
      setSaveCorrectionsForFuture(false);
    });
  }

  return {
    editableCues,
    editingTranscriptId,
    saveCorrectionsForFuture,
    savingTranscript,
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
