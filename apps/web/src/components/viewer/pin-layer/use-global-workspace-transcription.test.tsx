// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeWalkthroughAudioAction } from "@/app/actions/transcript-actions";
import type { AiJobReadModelItem } from "@/lib/ai-job-read-model";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { useGlobalWorkspaceTranscription } from "./use-global-workspace-transcription";

vi.mock("@/app/actions/transcript-actions", () => ({
  transcribeWalkthroughAudioAction: vi.fn(),
}));

const recording: AudioRecordingRecord = {
  id: "recording-1",
  duration_ms: 60_000,
  storage_path: "recording.webm",
  started_at: "2026-05-29T12:00:00Z",
  ended_at: "2026-05-29T12:01:00Z",
  paused_at: null,
  paused_duration_ms: 0,
};

describe("useGlobalWorkspaceTranscription", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("maps an active durable transcription job into disabled transcribing UI", async () => {
    vi.stubGlobal("fetch", fetchJobs([aiJob({ status: "queued" })]));

    render(<Harness />);

    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("transcribing"),
    );
    expect(screen.getByRole("button", { name: "Transcript queued" })).toBeDisabled();
    expect(screen.getByTestId("message")).toHaveTextContent("Transcript queued");
  });

  it("surfaces safe durable failure copy", async () => {
    vi.stubGlobal(
      "fetch",
      fetchJobs([
        aiJob({
          status: "failed",
          error: {
            code: "provider_timeout",
            message: "This took too long on our side. Try again in a moment.",
          },
          presentation: {
            state: "failed",
            label: "Transcription failed",
            isActive: false,
            disablesPrimaryAction: false,
          },
        }),
      ]),
    );

    render(<Harness />);

    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("failed"),
    );
    expect(screen.getByRole("button", { name: "Transcribe" })).not.toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This took too long on our side. Try again in a moment.",
    );
  });

  it("says Transcribing for as long as the request takes", async () => {
    vi.stubGlobal("fetch", fetchJobs([]));
    vi.mocked(transcribeWalkthroughAudioAction).mockReturnValue(new Promise(() => {}));
    render(<Harness />);
    await waitFor(() => expect(screen.getByRole("button")).not.toBeDisabled());
    act(() => screen.getByRole("button").click());
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(screen.getByTestId("status")).toHaveTextContent("transcribing");
  });

  it("keeps the panel up and says so when the connection drops mid-request", async () => {
    vi.stubGlobal("fetch", fetchJobs([]));
    vi.mocked(transcribeWalkthroughAudioAction).mockRejectedValue(new Error("network error"));
    render(<Harness />);
    act(() => screen.getByRole("button", { name: "Transcribe" }).click());
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("We can’t reach the server. Check your connection and try again."),
    );
    expect(screen.getByTestId("status")).toHaveTextContent("failed");
  });

  it("leaves one recording's message behind when the panel moves to another (#833)", async () => {
    vi.stubGlobal("fetch", fetchJobs([]));
    vi.mocked(transcribeWalkthroughAudioAction).mockResolvedValue({
      ok: false,
      reason: "Transcription is already complete.",
    });
    const { rerender } = render(<Harness />);
    act(() => screen.getByRole("button", { name: "Transcribe" }).click());
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Transcription is already complete."),
    );

    rerender(<Harness shown={{ ...recording, id: "recording-2" }} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not poll when no active durable job exists", async () => {
    vi.useFakeTimers();
    const fetchMock = fetchJobs([]);
    vi.stubGlobal("fetch", fetchMock);

    render(<Harness />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(8_500);
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function Harness({ shown = recording }: { shown?: AudioRecordingRecord }) {
  const transcription = useGlobalWorkspaceTranscription({
    walkthroughId: "walkthrough-1",
    transcriptionMode: "auto",
    recordingId: shown.id,
    selectedRecording: shown,
    latestCompletedRecording: shown,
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
    <div>
      <div data-testid="status">{transcription.status}</div>
      <div data-testid="message">{transcription.transcriptionJobMessage}</div>
      {transcription.transcriptionError ? (
        <p role="alert">{transcription.transcriptionError}</p>
      ) : null}
      <button
        type="button"
        disabled={!transcription.canRunTranscription}
        onClick={transcription.onRunTranscription}
      >
        {transcription.transcriptionButtonLabel ?? "Transcribe"}
      </button>
    </div>
  );
}

function fetchJobs(jobs: AiJobReadModelItem[]) {
  return vi.fn(async () =>
    new Response(JSON.stringify({ jobs }), {
      headers: { "content-type": "application/json" },
    }),
  );
}

function aiJob(
  overrides: Omit<Partial<AiJobReadModelItem>, "presentation"> & {
    presentation?: Partial<AiJobReadModelItem["presentation"]>;
  } = {},
): AiJobReadModelItem {
  const { presentation: presentationOverrides, ...itemOverrides } = overrides;
  const status = overrides.status ?? "queued";
  const presentationState =
    status === "failed"
      ? "failed"
      : status === "succeeded"
        ? "complete"
        : status;

  return {
    id: "job-1",
    walkthroughId: "walkthrough-1",
    surface: "transcription",
    status,
    source: {
      table: "audio_recordings",
      id: "recording-1",
    },
    target: {
      table: "transcripts",
      id: null,
      kind: "raw_and_cleaned",
    },
    provider: {
      name: null,
      model: null,
      profile: "auto",
    },
    attempts: 0,
    maxAttempts: 3,
    runAfter: "2026-05-30T04:00:00.000Z",
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: "2026-05-30T04:00:00.000Z",
    updatedAt: "2026-05-30T04:00:00.000Z",
    error: null,
    resultIds: {},
    presentation: {
      surface: "transcription",
      state: presentationState,
      label: status === "queued" ? "Transcript queued" : "Transcribing",
      isActive: status === "queued" || status === "running" || status === "retrying",
      isTerminal: status === "failed" || status === "succeeded",
      showsOutput: false,
      canRetry: false,
      canCancel: status === "queued" || status === "running" || status === "retrying",
      disablesPrimaryAction:
        status === "queued" || status === "running" || status === "retrying",
      outputFreshness: "missing",
      job: {
        status,
        attempts: 0,
        maxAttempts: 3,
        errorCode: null,
      },
      ...presentationOverrides,
    },
    ...itemOverrides,
  };
}
