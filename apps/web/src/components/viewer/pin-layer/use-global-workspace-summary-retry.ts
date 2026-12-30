"use client";

import { useState } from "react";
import { generateMeetingNotesForTranscriptAction } from "@/app/actions/meeting-note-actions";
import type { UserPreferences } from "@/lib/user-preferences";
import type { TranscriptInsightRecord, TranscriptRecord } from "@/lib/walkthroughs";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";

export type SummaryRetryState = {
  /** The recording has a transcript, but no engine wrote its Summary (#794). */
  needed: boolean;
  writing: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Writes the Summary again from a transcript that is already there. */
export function useGlobalWorkspaceSummaryRetry({
  walkthroughId,
  mode,
  transcript,
  insight,
  contextLoaded,
  onWritten,
}: {
  walkthroughId: string;
  mode: UserPreferences["transcriptionMode"];
  transcript: TranscriptRecord | null;
  insight: TranscriptInsightRecord | null;
  contextLoaded: boolean;
  onWritten: (recordingId: string) => Promise<void>;
}): SummaryRetryState {
  // Kept with its transcript, so another recording never shows this one's state.
  const [run, setRun] = useState<{ transcriptId: string; error: string | null } | null>(null);
  const current = run && run.transcriptId === transcript?.id ? run : null;
  const writing = current !== null && current.error === null;
  // Older Summaries with no engine are the transcript's first lines. One a
  // person has edited since is theirs, and stays.
  const notWritten =
    insight === null || (insight.provider === "fallback" && !insight.ai?.editedAt);

  async function onRetry() {
    if (!transcript?.recording_id || writing) return;
    const transcriptId = transcript.id;
    setRun({ transcriptId, error: null });
    let error: string;
    try {
      const result = await generateMeetingNotesForTranscriptAction({
        walkthroughId,
        transcriptId,
        mode,
        regenerate: true,
      });
      if (result.ok && result.insightId) {
        await onWritten(transcript.recording_id);
        setRun((now) => (now?.transcriptId === transcriptId ? null : now));
        return;
      }
      error = (result.ok ? result.failureReason : result.reason) ?? "The Summary could not be written.";
    } catch (caught) {
      error = unplannedFailureWords("The Summary could not be written", caught);
    }
    setRun((now) => (now?.transcriptId === transcriptId ? { transcriptId, error } : now));
  }

  return {
    needed: transcript !== null && contextLoaded && notWritten,
    writing,
    error: current?.error ?? null,
    onRetry: () => void onRetry(),
  };
}
