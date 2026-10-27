// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import { useGlobalWorkspaceAudio } from "./use-global-workspace-audio";

const getSignedReadUrlForRecordingAction = vi.hoisted(() => vi.fn());
const deleteWalkthroughRecordingAction = vi.hoisted(() => vi.fn());
const transcribeWalkthroughAudioAction = vi.hoisted(() => vi.fn());
const updateTranscriptCuesAction = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  getSignedReadUrlForRecordingAction,
  deleteWalkthroughRecordingAction,
}));

vi.mock("@/app/actions/transcript-actions", () => ({
  transcribeWalkthroughAudioAction,
  updateTranscriptCuesAction,
}));

const oldRecording = recording(
  "recording-old",
  "2026-05-29T12:00:00Z",
  "2026-05-29T12:01:00Z",
);
const newRecording = recording(
  "recording-new",
  "2026-05-29T12:05:00Z",
  "2026-05-29T12:06:00Z",
);

function recording(
  id: string,
  startedAt: string,
  endedAt: string | null,
): AudioRecordingRecord {
  return {
    id,
    duration_ms: endedAt ? 60_000 : null,
    storage_path: endedAt ? `${id}.webm` : null,
    started_at: startedAt,
    ended_at: endedAt,
    paused_at: null,
    paused_duration_ms: 0,
  };
}

function transcript(
  id: string,
  text: string | null,
  kind: TranscriptRecord["kind"] = "raw",
): TranscriptRecord {
  return {
    id,
    recording_id: newRecording.id,
    kind,
    storage_path: `${id}.txt`,
    text,
    created_at: "2026-05-29T12:07:00Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function transcriptContext(summary: string) {
  return {
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [{
      id: "context-insight",
      recording_id: newRecording.id,
      transcript_id: "raw-1",
      provider: "cloud",
      model: "nova",
      summary,
      talking_points: [],
      sections: [],
      next_steps: [],
      document_json: { type: "doc", content: [] },
      created_at: "2026-05-29T12:08:00Z",
    }],
    actionItems: [],
  };
}

function contextResponse(summary: string): Response {
  return { ok: true, json: async () => transcriptContext(summary) } as Response;
}

function Harness({
  activeTab,
  transcripts = [transcript("raw-1", "Saved transcript")],
  transcriptCues = [],
  transcriptInsights = [],
  actionItems = [],
}: {
  activeTab: "audio" | "actions" | null;
  transcripts?: TranscriptRecord[];
  transcriptCues?: TranscriptCueRecord[];
  transcriptInsights?: TranscriptInsightRecord[];
  actionItems?: ActionItemRecord[];
}) {
  const workspace = useGlobalWorkspaceAudio({
    activeTab,
    walkthroughId: "walkthrough-1",
    accountPlan: "pro",
    transcriptionMode: "auto",
    audioRecordings: [oldRecording, newRecording],
    latestCompletedRecording: newRecording,
    hasActiveRecording: false,
    transcripts,
    transcriptCues,
    transcriptInsights,
    actionItems,
  });

  return (
    <>
      <output data-testid="recording-id">{workspace.audioTab.recordingId ?? ""}</output>
      <output data-testid="completed-count">{workspace.completedRecordings.length}</output>
      <output data-testid="audio-url">{workspace.audioTab.audioUrl ?? ""}</output>
      <output data-testid="copy-text">{workspace.audioTab.copyText}</output>
      <output data-testid="insight-summary">{workspace.selectedInsight?.summary ?? ""}</output>
      <output data-testid="transcript-text">{workspace.transcriptText ?? ""}</output>
      <output data-testid="transcript-revision">
        {workspace.audioTab.visibleTranscriptRecord?.ai?.revision ?? 1}
      </output>
      <output data-testid="transcript-cue-count">
        {workspace.audioTab.visibleTranscriptCues.length}
      </output>
      <button type="button" onClick={workspace.audioTab.onStartTranscriptEdit}>
        Start edit
      </button>
      <button
        type="button"
        onClick={() =>
          workspace.audioTab.onTranscriptCuesChange([
            { startMs: 0, endMs: 1_000, text: "First edit" },
          ])
        }
      >
        First edit
      </button>
      <button
        type="button"
        onClick={() =>
          workspace.audioTab.onTranscriptCuesChange([
            { startMs: 0, endMs: 1_000, text: "Second edit" },
          ])
        }
      >
        Second edit
      </button>
      <button type="button" onClick={workspace.audioTab.onSaveTranscriptEdit}>
        Save edit
      </button>
    </>
  );
}

describe("useGlobalWorkspaceAudio", () => {
  beforeEach(() => {
    getSignedReadUrlForRecordingAction.mockResolvedValue({
      ok: true,
      signedReadUrl: "/signed-recording",
    });
    deleteWalkthroughRecordingAction.mockResolvedValue({ ok: true });
    transcribeWalkthroughAudioAction.mockResolvedValue({ ok: false, reason: "disabled" });
    updateTranscriptCuesAction.mockResolvedValue({
      ok: true,
      text: "updated",
      revision: 2,
      storagePath: "owner/walkthroughs/walk-1/transcripts/revision-2.txt",
      updatedAt: "2026-07-14T12:00:00Z",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/ai-jobs")) {
          return { ok: true, json: async () => ({ jobs: [] }) };
        }
        if (url.includes("/transcript-context")) {
          return {
            ok: true,
            json: async () => ({
              transcripts: [],
              transcriptCues: [],
              transcriptInsights: [],
              actionItems: [],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ transcriptId: "raw-1", text: "Loaded transcript" }),
        };
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("does no audio URL, AI job, or transcript text work while inactive", async () => {
    render(<Harness activeTab={null} transcripts={[transcript("raw-1", null)]} />);

    expect(screen.getByTestId("completed-count")).toHaveTextContent("0");
    await waitFor(() => {
      expect(getSignedReadUrlForRecordingAction).not.toHaveBeenCalled();
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });
  });

  it("loads audio URL and status only for the active audio tab", async () => {
    render(<Harness activeTab="audio" />);

    expect(screen.getByTestId("recording-id")).toHaveTextContent(newRecording.id);
    expect(screen.getByTestId("completed-count")).toHaveTextContent("2");

    await waitFor(() => {
      expect(getSignedReadUrlForRecordingAction).toHaveBeenCalledWith({
        recordingId: newRecording.id,
      });
    });
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/ai-jobs?"),
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/recordings/recording-new/transcript-context"),
        expect.objectContaining({ cache: "no-store" }),
      );
    });
  });

  it("loads transcript text for the actions tab without signing audio URLs", async () => {
    render(<Harness activeTab="actions" transcripts={[transcript("raw-1", null)]} />);

    await waitFor(() => {
      expect(screen.getByTestId("transcript-text")).toHaveTextContent("Loaded transcript");
    });
    expect(getSignedReadUrlForRecordingAction).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/transcripts/raw-1/text"),
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("loads selected recording transcript context for meeting notes", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/transcript-context")) {
        return {
          ok: true,
          json: async () => ({
            transcripts: [],
            transcriptCues: [],
            transcriptInsights: [
              {
                id: "insight-1",
                recording_id: newRecording.id,
                transcript_id: "raw-1",
                provider: "cloud",
                model: "nova",
                summary: "API summary",
                talking_points: [],
                sections: [],
                next_steps: [],
                document_json: { type: "doc", content: [] },
                created_at: "2026-05-29T12:08:00Z",
              },
            ],
            actionItems: [
              {
                id: "action-1",
                transcript_id: "raw-1",
                title: "Call the owner",
                status: "open",
                created_at: "2026-05-29T12:09:00Z",
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ transcriptId: "raw-1", text: "Loaded transcript" }),
      } as Response;
    });

    render(<Harness activeTab="actions" />);

    await waitFor(() => {
      expect(screen.getByTestId("copy-text")).toHaveTextContent("API summary");
      expect(screen.getByTestId("copy-text")).toHaveTextContent("Call the owner");
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/recordings/recording-new/transcript-context"),
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("refetches unfinished context on reopen without a late failure clearing the new request", async () => {
    const firstRequest = deferred<Response>();
    const reopenedRequest = deferred<Response>();
    const signals: AbortSignal[] = [];
    vi.mocked(globalThis.fetch).mockImplementation((_input, init) => {
      signals.push(init!.signal as AbortSignal);
      return signals.length === 1 ? firstRequest.promise : reopenedRequest.promise;
    });
    const { rerender } = render(<Harness activeTab="actions" />);

    await waitFor(() => expect(signals).toHaveLength(1));
    rerender(<Harness activeTab={null} />);
    expect(signals[0].aborted).toBe(true);
    rerender(<Harness activeTab="actions" />);
    await waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[1].aborted).toBe(false);

    await act(async () => {
      firstRequest.reject(new Error("Late canceled request failure"));
    });
    await act(async () => {
      reopenedRequest.resolve(contextResponse("Current summary"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("insight-summary")).toHaveTextContent("Current summary");
    });

    rerender(<Harness activeTab={null} />);
    rerender(<Harness activeTab="actions" />);
    expect(screen.getByTestId("insight-summary")).toHaveTextContent("Current summary");
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it.each(["response", "body"] as const)(
    "ignores canceled context that finishes its %s after the reopened request",
    async (phase) => {
      const abandonedResponse = deferred<Response>();
      const abandonedBody = deferred<ReturnType<typeof transcriptContext>>();
      const abandonedJson = vi.fn(() => abandonedBody.promise);
      const staleResponse = new Response(null, {status: 200});
      vi.spyOn(staleResponse, "json").mockImplementation(abandonedJson);
      vi.mocked(globalThis.fetch)
        .mockImplementationOnce(() => phase === "response"
          ? abandonedResponse.promise
          : Promise.resolve(staleResponse))
        .mockResolvedValueOnce(contextResponse("Current summary"));
      const { rerender } = render(<Harness activeTab="actions" />);

      await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
      if (phase === "body") {
        await waitFor(() => expect(abandonedJson).toHaveBeenCalledTimes(1));
      }
      rerender(<Harness activeTab={null} />);
      rerender(<Harness activeTab="actions" />);
      await waitFor(() => {
        expect(globalThis.fetch).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId("insight-summary")).toHaveTextContent("Current summary");
      });

      await act(async () => {
        abandonedResponse.resolve(staleResponse);
        abandonedBody.resolve(transcriptContext("Stale summary"));
      });
      expect(screen.getByTestId("insight-summary")).toHaveTextContent("Current summary");
      expect(screen.getByTestId("insight-summary")).not.toHaveTextContent("Stale summary");
      expect(abandonedJson).toHaveBeenCalledTimes(phase === "body" ? 1 : 0);
    },
  );

  it("reuses completed context when the workspace closes and reopens", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(contextResponse("Cached summary"));
    const { rerender } = render(<Harness activeTab="actions" />);

    await waitFor(() => {
      expect(screen.getByTestId("insight-summary")).toHaveTextContent("Cached summary");
    });
    rerender(<Harness activeTab={null} />);
    rerender(<Harness activeTab="actions" />);

    expect(screen.getByTestId("insight-summary")).toHaveTextContent("Cached summary");
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("uses locally committed transcript revisions and cues for consecutive saves", async () => {
    updateTranscriptCuesAction
      .mockResolvedValueOnce({
        ok: true,
        text: "First edit",
        revision: 2,
        storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
        updatedAt: "2026-07-14T12:00:00Z",
      })
      .mockResolvedValueOnce({
        ok: true,
        text: "Second edit",
        revision: 3,
        storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r3.txt",
        updatedAt: "2026-07-14T12:01:00Z",
      });
    render(<Harness activeTab="audio" />);

    fireEvent.click(screen.getByRole("button", { name: "Start edit" }));
    fireEvent.click(screen.getByRole("button", { name: "First edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save edit" }));
    await waitFor(() => {
      expect(updateTranscriptCuesAction).toHaveBeenNthCalledWith(1, {
        walkthroughId: "walkthrough-1",
        transcriptId: "raw-1",
        expectedRevision: 1,
        cues: [{ startMs: 0, endMs: 1_000, text: "First edit" }],
      });
      expect(screen.getByTestId("transcript-revision")).toHaveTextContent("2");
      expect(screen.getByTestId("transcript-cue-count")).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Start edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Second edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save edit" }));
    await waitFor(() => {
      expect(updateTranscriptCuesAction).toHaveBeenNthCalledWith(2, {
        walkthroughId: "walkthrough-1",
        transcriptId: "raw-1",
        expectedRevision: 2,
        cues: [{ startMs: 0, endMs: 1_000, text: "Second edit" }],
      });
      expect(screen.getByTestId("transcript-revision")).toHaveTextContent("3");
      expect(screen.getByTestId("transcript-cue-count")).toHaveTextContent("1");
    });
  });
});
