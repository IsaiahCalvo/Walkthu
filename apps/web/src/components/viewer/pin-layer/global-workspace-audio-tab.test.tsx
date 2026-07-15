// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AudioRecordingRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import {
  GlobalWorkspaceAudioTab,
  type GlobalWorkspaceAudioTabProps,
} from "./global-workspace-audio-tab";

const recording: AudioRecordingRecord = {
  id: "recording-1",
  duration_ms: 60_000,
  storage_path: "recording.webm",
  started_at: "2026-05-29T12:00:00Z",
  ended_at: "2026-05-29T12:01:00Z",
  paused_at: null,
  paused_duration_ms: 0,
};

const transcript: TranscriptRecord = {
  id: "transcript-1",
  recording_id: "recording-1",
  kind: "raw",
  storage_path: "raw.txt",
  text: "First cue",
  created_at: "2026-05-29T12:01:00Z",
};

const insight: TranscriptInsightRecord = {
  id: "insight-1",
  recording_id: "recording-1",
  transcript_id: "transcript-1",
  provider: "offline",
  model: "local",
  summary: "Scope confirmed.",
  talking_points: [],
  sections: [],
  next_steps: [],
  document_json: { type: "doc", content: [] },
  created_at: "2026-05-29T12:02:00Z",
};

function audioTabProps(
  overrides: Partial<GlobalWorkspaceAudioTabProps> = {},
): GlobalWorkspaceAudioTabProps {
  return {
    accountPlan: "pro",
    audioCurrentMs: 0,
    audioError: null,
    audioUrl: null,
    canRunTranscription: true,
    cloudAllowed: true,
    completedRecordings: [recording],
    confirmDeleteRecordingOpen: false,
    copyState: "idle",
    copyText: "Scope confirmed.",
    deleteRecordingError: null,
    editableCues: [],
    editingTranscriptId: null,
    hasActiveRecording: false,
    recordingId: "recording-1",
    recordingIndex: 0,
    saveCorrectionsForFuture: false,
    savingTranscript: false,
    selectedInsight: null,
    selectedRecording: recording,
    showOriginalPolished: false,
    status: "not_started",
    transcriptEditError: null,
    transcriptEditStatus: "idle",
    transcriptTextError: null,
    transcriptView: "raw",
    transcriptionButtonLabel: null,
    transcriptionError: null,
    transcriptionJobMessage: null,
    transcriptionWarning: null,
    visibleTranscript: null,
    visibleTranscriptCues: [],
    visibleTranscriptRecord: null,
    loadingTranscriptText: false,
    onAudioTimeUpdate: vi.fn(),
    onCancelDeleteRecording: vi.fn(),
    onCancelTranscriptEdit: vi.fn(),
    onConfirmDeleteRecording: vi.fn(),
    onCopyMeetingNotes: vi.fn(),
    onDeleteRecordingRequest: vi.fn(),
    onNextRecording: vi.fn(),
    onPreviousRecording: vi.fn(),
    onRunTranscription: vi.fn(),
    onSaveCorrectionsForFutureChange: vi.fn(),
    onSaveTranscriptEdit: vi.fn(),
    onStartTranscriptEdit: vi.fn(),
    onTranscriptCuesChange: vi.fn(),
    onTranscriptViewChange: vi.fn(),
    ...overrides,
  };
}

describe("GlobalWorkspaceAudioTab", () => {
  afterEach(() => {
    cleanup();
  });

  it("forwards transcript view and edit actions", () => {
    const onStartTranscriptEdit = vi.fn();
    const onTranscriptViewChange = vi.fn();

    render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          showOriginalPolished: true,
          visibleTranscript: "First cue",
          visibleTranscriptCues: [{ startMs: 0, endMs: 1_000, text: "First cue" }],
          visibleTranscriptRecord: transcript,
          onStartTranscriptEdit,
          onTranscriptViewChange,
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Polished" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    expect(onTranscriptViewChange).toHaveBeenCalledWith("cleaned");
    expect(onStartTranscriptEdit).toHaveBeenCalled();
  });

  it("offers explicit future reuse only while editing a polished transcript", () => {
    const onSaveCorrectionsForFutureChange = vi.fn();
    const cleanedTranscript: TranscriptRecord = {
      ...transcript,
      kind: "cleaned",
      storage_path: "cleaned.txt",
    };

    const { rerender } = render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          editingTranscriptId: cleanedTranscript.id,
          visibleTranscript: "First cue",
          visibleTranscriptCues: [
            { startMs: 0, endMs: 1_000, text: "First cue" },
          ],
          visibleTranscriptRecord: cleanedTranscript,
          onSaveCorrectionsForFutureChange,
        })}
      />,
    );

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Use word and phrase corrections in future transcripts",
      }),
    );
    expect(onSaveCorrectionsForFutureChange).toHaveBeenCalled();

    rerender(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          editingTranscriptId: transcript.id,
          visibleTranscript: "First cue",
          visibleTranscriptCues: [
            { startMs: 0, endMs: 1_000, text: "First cue" },
          ],
          visibleTranscriptRecord: transcript,
        })}
      />,
    );
    expect(
      screen.queryByRole("checkbox", {
        name: "Use word and phrase corrections in future transcripts",
      }),
    ).not.toBeInTheDocument();
  });

  it("keeps delete confirmation actions wired", () => {
    const onCancelDeleteRecording = vi.fn();
    const onConfirmDeleteRecording = vi.fn();

    render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          confirmDeleteRecordingOpen: true,
          onCancelDeleteRecording,
          onConfirmDeleteRecording,
        })}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Delete recording confirmation" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(onCancelDeleteRecording).toHaveBeenCalled();
    expect(onConfirmDeleteRecording).toHaveBeenCalled();
  });

  it("renders summary copy state and forwards copy clicks", () => {
    const onCopyMeetingNotes = vi.fn();

    render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          copyState: "copied",
          selectedInsight: insight,
          onCopyMeetingNotes,
        })}
      />,
    );

    expect(screen.getByText("Scope confirmed.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Copied" }));

    expect(onCopyMeetingNotes).toHaveBeenCalled();
  });

  it("shows durable transcription job copy", () => {
    render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          canRunTranscription: false,
          transcriptionButtonLabel: "Retrying transcription",
          transcriptionJobMessage:
            "Retrying transcription: The provider timed out. Retry in a moment.",
          transcriptionError: "The provider timed out. Retry in a moment.",
        })}
      />,
    );

    expect(screen.getByRole("button", { name: "Retrying transcription" })).toBeDisabled();
    expect(
      screen.getByText(
        "Retrying transcription: The provider timed out. Retry in a moment.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The provider timed out. Retry in a moment.",
    );
  });

  it("describes non-cloud transcription without promising a device-local pack", () => {
    render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          accountPlan: "free",
          cloudAllowed: false,
        })}
      />,
    );

    expect(
      screen.getByText(
        "Cloud transcription is not available for this account. Server-local processing is available only when configured.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/device pack/i)).not.toBeInTheDocument();
  });
});
