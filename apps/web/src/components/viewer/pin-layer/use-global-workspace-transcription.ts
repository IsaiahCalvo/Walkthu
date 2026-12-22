"use client";

import { useTranscriptionReady } from "@/components/transcription-ready-context";
import { canTranscribeWith } from "@/lib/transcription-ready";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  deriveAudioTranscriptionStatus,
  type AudioTranscriptionStatus,
  type MeetingDocumentJson,
} from "@walkthrough/shared";
import { transcribeWalkthroughAudioAction } from "@/app/actions/transcript-actions";
import type { AiJobReadModelItem } from "@/lib/ai-job-read-model";
import type { UserPreferences } from "@/lib/user-preferences";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import { recordsFromTranscriptionResult, type TranscriptView } from "./global-workspace-model";

const AI_JOB_POLL_INTERVAL_MS = 4_000;

type UseGlobalWorkspaceTranscriptionArgs = {
  enabled?: boolean;
  walkthroughId: string;
  transcriptionMode: UserPreferences["transcriptionMode"];
  recordingId: string | null;
  selectedRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  hasActiveRecording: boolean;
  hasCleanedTranscript: boolean;
  cloudAllowed: boolean;
  setTranscriptView: Dispatch<SetStateAction<TranscriptView>>;
  setLocalTranscripts: Dispatch<SetStateAction<TranscriptRecord[]>>;
  setLocalTranscriptCues: Dispatch<SetStateAction<TranscriptCueRecord[]>>;
  setLocalActionItems: Dispatch<SetStateAction<ActionItemRecord[]>>;
  setLocalTranscriptInsights: Dispatch<SetStateAction<TranscriptInsightRecord[]>>;
  /** Loads what the server wrote for this recording, its real line times included. */
  refresh: (recordingId: string) => void;
};

export function useGlobalWorkspaceTranscription({
  enabled = true,
  walkthroughId,
  transcriptionMode,
  recordingId,
  selectedRecording,
  latestCompletedRecording,
  hasActiveRecording,
  hasCleanedTranscript,
  cloudAllowed,
  setTranscriptView,
  setLocalTranscripts,
  setLocalTranscriptCues,
  setLocalActionItems,
  setLocalTranscriptInsights,
  refresh,
}: UseGlobalWorkspaceTranscriptionArgs) {
  // Each answer belongs to the recording it was asked for: the pager moves on
  // when a new one uploads (#833).
  const [failure, setFailure] = useState<{ recordingId: string; reason: string } | null>(null);
  const transcriptionError = failure?.recordingId === recordingId ? failure.reason : null;
  const recordingIdRef = useRef(recordingId);
  const [transcriptionJob, setTranscriptionJob] = useState<AiJobReadModelItem | null>(null);
  const [localStatus, setLocalStatus] = useState<AudioTranscriptionStatus>(() =>
    deriveAudioTranscriptionStatus({
      hasRecording: latestCompletedRecording !== null,
      hasActiveRecording,
      hasCleanedTranscript,
    }),
  );
  const [, startTranscription] = useTransition();
  const cleaningTimerRef = useRef<number | null>(null);
  const fetchSequenceRef = useRef(0);
  const activeJobIdRef = useRef<string | null>(null);
  const refreshRef = useRef(refresh);
  const jobIsRecoverable = transcriptionJob?.isRecoverable === true;
  const status = audioStatusFromAiJob(transcriptionJob, localStatus);
  const activeJobDisablesTranscription =
    !jobIsRecoverable &&
    (transcriptionJob?.presentation.disablesPrimaryAction ?? false);
  const transcriptionJobMessage = messageForAiJob(transcriptionJob);
  const durableTranscriptionError = errorForAiJob(transcriptionJob);
  const transcriptionButtonLabel = buttonLabelForAiJob(transcriptionJob);
  const transcriptionReady = useTranscriptionReady();
  const serverCanTranscribe = canTranscribeWith(
    { cloud: transcriptionReady.cloud && cloudAllowed, local: transcriptionReady.local },
    transcriptionMode,
  );
  const canRunTranscription =
    enabled &&
    serverCanTranscribe &&
    !hasActiveRecording &&
    recordingId !== null &&
    !activeJobDisablesTranscription &&
    status !== "transcribing" &&
    status !== "cleaning";

  useEffect(() => {
    refreshRef.current = refresh;
    recordingIdRef.current = recordingId;
  }, [recordingId, refresh]);

  const loadAiJobStatus = useCallback(async () => {
    const currentRecordingId = recordingId;
    const sequence = fetchSequenceRef.current + 1;
    fetchSequenceRef.current = sequence;

    if (!enabled || !currentRecordingId) {
      activeJobIdRef.current = null;
      setTranscriptionJob(null);
      return;
    }

    try {
      const searchParams = new URLSearchParams({
        surface: "transcription",
        sourceTable: "audio_recordings",
        sourceId: currentRecordingId,
        limit: "1",
      });
      const response = await fetch(
        `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/ai-jobs?${searchParams.toString()}`,
        {
          cache: "no-store",
        },
      );

      if (!response.ok) {
        throw new Error("Transcription status could not be loaded.");
      }

      const payload = (await response.json()) as { jobs?: unknown };
      const jobs = Array.isArray(payload.jobs)
        ? payload.jobs.filter(isAiJobReadModelItem)
        : [];
      const nextJob = jobs[0] ?? null;
      if (fetchSequenceRef.current !== sequence) return;

      const previousActiveJobId = activeJobIdRef.current;
      setTranscriptionJob(nextJob);

      if (
        nextJob?.status === "succeeded" &&
        previousActiveJobId === nextJob.id
      ) {
        refreshRef.current(currentRecordingId);
      }

      activeJobIdRef.current =
        nextJob?.presentation.isActive === true ? nextJob.id : null;
    } catch {
      if (fetchSequenceRef.current !== sequence) return;
      activeJobIdRef.current = null;
      setTranscriptionJob(null);
    }
  }, [enabled, recordingId, walkthroughId]);

  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => {
      setLocalStatus(
        deriveAudioTranscriptionStatus({
          hasRecording: selectedRecording !== null,
          hasActiveRecording,
          hasCleanedTranscript,
        }),
      );
    });
  }, [enabled, selectedRecording, hasActiveRecording, hasCleanedTranscript]);

  useEffect(() => {
    if (!enabled) return;
    let canceled = false;
    queueMicrotask(() => {
      if (!canceled) void loadAiJobStatus();
    });
    return () => {
      canceled = true;
    };
  }, [enabled, loadAiJobStatus]);

  useEffect(() => {
    if (!enabled) return;
    if (transcriptionJob?.presentation.isActive !== true) return;
    const interval = window.setInterval(() => {
      void loadAiJobStatus();
    }, AI_JOB_POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [enabled, loadAiJobStatus, transcriptionJob?.id, transcriptionJob?.presentation.isActive]);

  useEffect(() => {
    return () => {
      if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
    };
  }, []);

  function runTranscription() {
    if (!enabled || !recordingId || !canRunTranscription) return;
    if (transcriptionMode === "cloud" && !cloudAllowed) {
      setFailure({ recordingId, reason: "Cloud transcription is not available on this account." });
      return;
    }
    setFailure(null);
    setTranscriptionJob(null);
    setLocalStatus("transcribing");
    if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
    cleaningTimerRef.current = window.setTimeout(() => {
      setLocalStatus((current) => (current === "transcribing" ? "cleaning" : current));
    }, 350);
    startTranscription(async () => {
      const result = await transcribeWalkthroughAudioAction({
        walkthroughId,
        recordingId,
        mode: transcriptionMode,
      });
      if (cleaningTimerRef.current !== null) {
        window.clearTimeout(cleaningTimerRef.current);
        cleaningTimerRef.current = null;
      }
      const stillShown = recordingIdRef.current === recordingId;
      if (!result.ok) {
        setFailure({ recordingId, reason: result.reason });
        if (!stillShown) return;
        setLocalStatus("failed");
        void loadAiJobStatus();
        return;
      }
      const createdAt = new Date().toISOString();
      const localRecords = recordsFromTranscriptionResult({
        recordingId,
        result,
        createdAt,
      });
      setLocalTranscripts((prev) => [
        ...prev.filter((transcript) => transcript.recording_id !== recordingId),
        ...localRecords.transcripts,
      ]);
      setLocalTranscriptCues((prev) => prev.filter((cue) => cue.recording_id !== recordingId));
      setLocalActionItems((prev) => [
        ...prev.filter((item) => item.transcript_id !== result.cleanedTranscriptId),
        ...localRecords.actionItems,
      ]);
      setLocalTranscriptInsights((prev) => [
        ...prev.filter((insight) => insight.recording_id !== recordingId),
        ...localRecords.transcriptInsights,
      ]);
      refresh(recordingId);
      if (!stillShown) return;
      setLocalStatus("done");
      setTranscriptView("cleaned");
      void loadAiJobStatus();
    });
  }

  function handleMeetingNotesSaved(
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
    updatedAt?: string,
  ) {
    setLocalTranscriptInsights((prev) => {
      const withoutCurrent = prev.filter((item) => item.id !== insight.id);
      return [
        {
          ...insight,
          document_json: documentJson,
          ...(updatedAt ? { updated_at: updatedAt } : {}),
        },
        ...withoutCurrent,
      ];
    });
  }

  return {
    canRunTranscription,
    transcriptionUnavailableReason: serverCanTranscribe
      ? null
      : transcriptionReady.cloud && !cloudAllowed
        ? "Transcription isn’t part of this plan."
        : recordingId
          ? "Transcription isn’t turned on yet. Your recording is saved, and you can transcribe it once it is."
          : hasActiveRecording
            ? "Transcription isn’t turned on yet."
            // No recording on this walk: say so, not that one is saved (#965).
            : "No recording yet, so there is nothing to transcribe.",
    status,
    transcriptionButtonLabel,
    transcriptionError: transcriptionError ?? durableTranscriptionError,
    transcriptionJobMessage,
    handleMeetingNotesSaved,
    onRunTranscription: runTranscription,
  };
}

function audioStatusFromAiJob(
  job: AiJobReadModelItem | null,
  fallback: AudioTranscriptionStatus,
): AudioTranscriptionStatus {
  if (!job) return fallback;

  if (job.presentation.isActive && job.isRecoverable !== true) {
    return "transcribing";
  }

  if (job.presentation.state === "failed") {
    return "failed";
  }

  if (
    job.presentation.state === "complete" ||
    job.presentation.state === "stale"
  ) {
    return "done";
  }

  return fallback;
}

function messageForAiJob(job: AiJobReadModelItem | null): string | null {
  if (!job) return null;
  const state = job.presentation.state;

  if (state === "failed" || state === "complete" || state === "not_requested") {
    return null;
  }

  if (job.isRecoverable === true) {
    if (job.error) {
      return `${job.presentation.label}: ${job.error.message}`;
    }
    return `${job.presentation.label}. Select Retry transcription to continue.`;
  }

  if (state === "retrying" && job.error) {
    return `${job.presentation.label}: ${job.error.message}`;
  }

  if (
    state === "queued" ||
    state === "running" ||
    state === "retrying" ||
    state === "canceled" ||
    state === "superseded" ||
    state === "stale"
  ) {
    return job.presentation.label;
  }

  return null;
}

function errorForAiJob(job: AiJobReadModelItem | null): string | null {
  if (!job || job.presentation.state !== "failed") return null;
  return job.error?.message ?? job.presentation.label;
}

function buttonLabelForAiJob(job: AiJobReadModelItem | null): string | null {
  if (job?.isRecoverable === true) return "Retry transcription";
  return job?.presentation.isActive === true ? job.presentation.label : null;
}

function isAiJobReadModelItem(value: unknown): value is AiJobReadModelItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const presentation = record.presentation;
  return (
    typeof record.id === "string" &&
    record.surface === "transcription" &&
    typeof record.status === "string" &&
    Boolean(presentation) &&
    typeof presentation === "object" &&
    !Array.isArray(presentation) &&
    typeof (presentation as Record<string, unknown>).label === "string" &&
    typeof (presentation as Record<string, unknown>).isActive === "boolean"
  );
}
