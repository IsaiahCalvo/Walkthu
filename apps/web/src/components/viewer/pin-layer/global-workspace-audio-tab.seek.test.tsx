// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AudioRecordingRecord,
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
    deletedRecordings: [],
    restoringRecordingId: null,
    restoreRecordingError: null,
    sourceAudioDeleted: null,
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
    transcriptionUnavailableReason: null,
    transcriptionWarning: null,
    visibleTranscript: null,
    visibleTranscriptCues: [],
    cuesByRecording: {},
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
    onRestoreRecording: vi.fn(),
    onRunTranscription: vi.fn(),
    onSaveCorrectionsForFutureChange: vi.fn(),
    onSaveTranscriptEdit: vi.fn(),
    onStartTranscriptEdit: vi.fn(),
    onTranscriptCuesChange: vi.fn(),
    onTranscriptViewChange: vi.fn(),
    ...overrides,
  };
}

// #567: a clicked transcript line moves the Audio player to it.
describe("GlobalWorkspaceAudioTab transcript seeking", () => {
  afterEach(() => cleanup());

  it("moves playback to the clicked line", () => {
    const onAudioTimeUpdate = vi.fn();
    const { container } = render(
      <GlobalWorkspaceAudioTab
        {...audioTabProps({
          audioUrl: "https://example.com/a.webm",
          visibleTranscript: "First line\nLater line",
          visibleTranscriptCues: [
            { startMs: 0, endMs: 5_000, text: "First line" },
            { startMs: 5_000, endMs: 9_000, text: "Later line" },
          ],
          visibleTranscriptRecord: transcript,
          onAudioTimeUpdate,
        })}
      />,
    );
    const audio = container.querySelector("audio")!;
    let now = 0;
    Object.defineProperty(audio, "duration", { configurable: true, get: () => 60 });
    Object.defineProperty(audio, "currentTime", { configurable: true, get: () => now, set: (v: number) => { now = v; } });

    fireEvent.click(screen.getByRole("button", { name: /Later line/ }));
    expect(now).toBe(5);
    expect(onAudioTimeUpdate).toHaveBeenLastCalledWith(5_000);
  });
});
