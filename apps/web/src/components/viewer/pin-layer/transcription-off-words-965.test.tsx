// @vitest-environment jsdom
// Walkthru #965 (rough-edges sweep, Dec 8): on a walk with no audio, the
// Audio panel said "Your recording is saved" under the greyed Transcribe.
// There was no recording. It now says there is none yet, and keeps the
// transcription words for a walk that has one.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { useGlobalWorkspaceTranscription } from "./use-global-workspace-transcription";

vi.mock("@/app/actions/transcript-actions", () => ({ transcribeWalkthroughAudioAction: vi.fn() }));
// Transcription is off on this server, as it is live today.
const waiting = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/pending-recordings", () => ({
  listPendingRecordings: vi.fn(async () => waiting.rows),
  pendingRecordingsVersion: () => 0,
  subscribePendingRecordings: () => () => {},
}));
vi.mock("@/components/transcription-ready-context", () => ({
  useTranscriptionReady: () => ({ cloud: false, local: false }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const recording: AudioRecordingRecord = {
  id: "recording-1",
  duration_ms: 60_000,
  storage_path: "recording.webm",
  started_at: "2026-05-29T12:00:00Z",
  ended_at: "2026-05-29T12:01:00Z",
  paused_at: null,
  paused_duration_ms: 0,
};

function Reason({ withRecording, recordingNow = false }: { withRecording: boolean; recordingNow?: boolean }) {
  const transcription = useGlobalWorkspaceTranscription({
    walkthroughId: "walkthrough-1",
    transcriptionMode: "auto",
    recordingId: withRecording ? recording.id : null,
    selectedRecording: withRecording ? recording : null,
    latestCompletedRecording: withRecording ? recording : null,
    hasActiveRecording: recordingNow,
    hasCleanedTranscript: false,
    cloudAllowed: true,
    setTranscriptView: vi.fn(),
    setLocalTranscripts: vi.fn(),
    setLocalTranscriptCues: vi.fn(),
    setLocalActionItems: vi.fn(),
    setLocalTranscriptInsights: vi.fn(),
    refresh: vi.fn(),
  });
  return <p data-testid="reason">{transcription.transcriptionUnavailableReason}</p>;
}

it("says there is no recording yet when the walk has none", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ jobs: [] }))));
  render(<Reason withRecording={false} />);
  expect(screen.getByTestId("reason").textContent).toBe("No recording yet, so there is nothing to transcribe.");
});

it("says the recording is still on this device while it waits to upload (#1066)", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ jobs: [] }))));
  waiting.rows = [{ recordingId: "recording-1" }];
  render(<Reason withRecording={false} />);
  expect(await screen.findByText("The recording is still on this device. You can transcribe it once it uploads.")).toBeTruthy();
  waiting.rows = [];
});

it("keeps the transcription words while the first take is recording", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ jobs: [] }))));
  render(<Reason withRecording={false} recordingNow />);
  expect(screen.getByTestId("reason").textContent).toBe("Transcription isn’t turned on yet.");
});

it("still says the recording is saved when there is one", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ jobs: [] }))));
  render(<Reason withRecording />);
  expect(screen.getByTestId("reason").textContent).toBe(
    "Transcription isn’t turned on yet. Your recording is saved, and you can transcribe it once it is.",
  );
});
