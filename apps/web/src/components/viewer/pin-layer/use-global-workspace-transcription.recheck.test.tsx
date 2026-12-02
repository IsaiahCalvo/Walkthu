// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiJobReadModelItem } from "@/lib/ai-job-read-model";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { useGlobalWorkspaceTranscription } from "./use-global-workspace-transcription";

const actionMocks = vi.hoisted(() => ({
  transcribeWalkthroughAudioAction: vi.fn(),
}));

vi.mock("@/app/actions/transcript-actions", () => ({
  transcribeWalkthroughAudioAction: actionMocks.transcribeWalkthroughAudioAction,
}));

const recording: AudioRecordingRecord = {
  id: "recording-1",
  duration_ms: 60_000,
  storage_path: "recording.webm",
  started_at: "2026-12-02T12:00:00Z",
  ended_at: "2026-12-02T12:01:00Z",
  paused_at: null,
  paused_duration_ms: 0,
};

describe("Finding 8 (Audio tab UI): allows retrying stuck queued, retrying, and running jobs", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each(["queued", "retrying", "running"] as const)(
    "enables Retry transcription for a recoverable stuck %s job and invokes the server action",
    async (stuckStatus) => {
      actionMocks.transcribeWalkthroughAudioAction.mockResolvedValue({
        ok: true,
        rawTranscriptId: "raw-1",
        cleanedTranscriptId: "clean-1",
        rawText: "Recovered text",
        cleanedText: "Recovered text",
        actionItems: [],
        actionItemCount: 0,
        transcriptionProvider: "offline",
        transcriptionModel: "whisper-local",
        aiJobId: "job-1",
        aiJobStatus: "succeeded",
        meetingNotesJobId: null,
        meetingNotesStatus: null,
      });

      const recoverableJob = {
        id: "job-1",
        walkthroughId: "walkthrough-1",
        surface: "transcription" as const,
        status: stuckStatus,
        source: { table: "audio_recordings", id: "recording-1" },
        target: { table: "transcripts", id: null, kind: "raw_and_cleaned" },
        provider: { name: null, model: null, profile: "auto" },
        attempts: stuckStatus === "queued" ? 0 : 1,
        maxAttempts: 3,
        runAfter: "2026-12-02T12:00:00.000Z",
        lockedAt: stuckStatus === "running" ? "2026-12-02T12:00:00.000Z" : null,
        startedAt: null,
        completedAt: null,
        canceledAt: null,
        createdAt: "2026-12-02T12:00:00.000Z",
        updatedAt: "2026-12-02T12:00:00.000Z",
        error: null,
        resultIds: {},
        isRecoverable: true,
        presentation: {
          surface: "transcription" as const,
          state: stuckStatus,
          label:
            stuckStatus === "queued"
              ? "Transcript queued"
              : stuckStatus === "retrying"
                ? "Retrying transcription"
                : "Transcribing",
          isActive: true,
          isTerminal: false,
          showsOutput: false,
          canRetry: false,
          canCancel: true,
          disablesPrimaryAction: true,
          outputFreshness: "missing" as const,
          job: { status: stuckStatus, attempts: 0, maxAttempts: 3, errorCode: null },
        },
      } as AiJobReadModelItem;

      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          new Response(JSON.stringify({ jobs: [recoverableJob] }), {
            headers: { "content-type": "application/json" },
          }),
        ),
      );

      render(<Harness />);

      const button = await waitFor(() =>
        screen.getByRole("button", { name: "Retry transcription" }),
      );
      expect(button).not.toBeDisabled();

      fireEvent.click(button);
      await waitFor(() =>
        expect(actionMocks.transcribeWalkthroughAudioAction).toHaveBeenCalledWith({
          walkthroughId: "walkthrough-1",
          recordingId: "recording-1",
          mode: "auto",
        }),
      );
    },
  );
});

function Harness() {
  const transcription = useGlobalWorkspaceTranscription({
    walkthroughId: "walkthrough-1",
    transcriptionMode: "auto",
    recordingId: "recording-1",
    selectedRecording: recording,
    latestCompletedRecording: recording,
    hasActiveRecording: false,
    hasCleanedTranscript: false,
    cloudAllowed: true,
    setTranscriptView: vi.fn(),
    setLocalTranscripts: vi.fn(),
    setLocalTranscriptCues: vi.fn(),
    setLocalActionItems: vi.fn(),
    setLocalTranscriptInsights: vi.fn(),
    refresh: vi.fn(),
  });

  return (
    <button
      type="button"
      onClick={transcription.onRunTranscription}
      disabled={!transcription.canRunTranscription}
    >
      {transcription.transcriptionButtonLabel ?? "Transcribe"}
    </button>
  );
}
