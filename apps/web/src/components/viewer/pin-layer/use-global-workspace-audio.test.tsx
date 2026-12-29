// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const listDeletedWalkthroughRecordingsAction = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true, recordings: [] as unknown[] })),
);
const restoreWalkthroughRecordingAction = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true })),
);
vi.mock("@/app/actions/recording-deletion-actions", () => ({
  listDeletedWalkthroughRecordingsAction,
  restoreWalkthroughRecordingAction,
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

function Harness({
  activeTab,
  transcripts = [transcript("raw-1", "Saved transcript")],
  transcriptCues = [],
  transcriptInsights = [],
  actionItems = [],
  latest = newRecording,
}: {
  activeTab: "audio" | "actions" | null;
  latest?: AudioRecordingRecord;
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
    audioRecordings: [oldRecording, latest],
    latestCompletedRecording: latest,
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
      <output data-testid="can-transcribe">{String(workspace.audioTab.canRunTranscription)}</output>
      <output data-testid="copy-text">{workspace.audioTab.copyText}</output>
      <output data-testid="transcript-text">{workspace.transcriptText ?? ""}</output>
      <output data-testid="transcript-revision">
        {workspace.audioTab.visibleTranscriptRecord?.ai?.revision ?? 1}
      </output>
      <output data-testid="source-deleted">
        {workspace.audioTab.sourceAudioDeleted?.recordingId ?? ""}
      </output>
      <button
        type="button"
        onClick={() => workspace.audioTab.onRestoreRecording("recording-gone")}
      >
        Restore gone
      </button>
      <output data-testid="transcript-error">{workspace.audioTab.transcriptTextError ?? ""}</output>
      <output data-testid="can-edit">{String(workspace.audioTab.canEditTranscript)}</output>
      <button type="button" onClick={workspace.audioTab.onRetryTranscript}>
        Try again
      </button>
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
  it("keeps an audio-only deleted recording in the pager without loading audio, and restores it", async () => {
    listDeletedWalkthroughRecordingsAction.mockResolvedValueOnce({
      ok: true,
      recordings: [
        {
          recordingId: "recording-gone",
          startedAt: "2026-05-29T12:10:00Z",
          durationMs: 60_000,
          deletedAt: "2026-05-29T12:20:00Z",
          mode: "audio_only",
          restorableUntil: "2099-01-01T00:00:00Z",
          restorable: true,
        },
      ],
    });

    render(<Harness activeTab="audio" />);

    await waitFor(() =>
      expect(screen.getByTestId("completed-count")).toHaveTextContent("3"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("recording-id")).toHaveTextContent("recording-gone"),
    );
    expect(screen.getByTestId("source-deleted")).toHaveTextContent("recording-gone");
    expect(getSignedReadUrlForRecordingAction).not.toHaveBeenCalledWith(
      expect.objectContaining({ recordingId: "recording-gone" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Restore gone" }));
    await waitFor(() =>
      expect(restoreWalkthroughRecordingAction).toHaveBeenCalledWith({
        walkthroughId: "walkthrough-1",
        recordingId: "recording-gone",
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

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

  it("offers Transcribe only for a recording whose file reached the server", async () => {
    render(<Harness activeTab="audio" />);
    await waitFor(() => expect(screen.getByTestId("can-transcribe")).toHaveTextContent("true"));
    cleanup();

    render(<Harness activeTab="audio" latest={{ ...newRecording, storage_path: null }} />);
    await waitFor(() => expect(getSignedReadUrlForRecordingAction).toHaveBeenCalled());
    expect(screen.getByTestId("can-transcribe")).toHaveTextContent("false");
  });

  it("says a transcript could not be loaded, and Try again loads it (KAL-1048)", async () => {
    const answer = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) =>
      String(input).includes("/ai-jobs") ? answer(input, init) : ({ ok: false, status: 500 } as Response),
    );
    render(<Harness activeTab="audio" transcripts={[]} />);
    await waitFor(() => expect(screen.getByTestId("transcript-error")).toHaveTextContent(/could not/i));
    // Its line times are not here: an edit saved now would write made-up ones.
    expect(screen.getByTestId("can-edit")).toHaveTextContent("false");

    vi.mocked(globalThis.fetch).mockImplementation(answer);
    fireEvent.click(screen.getByText("Try again"));
    await waitFor(() => expect(screen.getByTestId("can-edit")).toHaveTextContent("true"));
    expect(screen.getByTestId("transcript-error")).toHaveTextContent("");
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

  it("preserves speaker labels and overlapping cue times from saved cue records into the Audio panel", () => {
    function SpeakerHarness() {
      const workspace = useGlobalWorkspaceAudio({
        walkthroughId: "walkthrough-1",
        activeTab: "audio",
        accountPlan: "pro",
        transcriptionMode: "auto",
        audioRecordings: [newRecording],
        latestCompletedRecording: newRecording,
        hasActiveRecording: false,
        transcripts: [
          {
            id: "raw-speakers",
            recording_id: newRecording.id,
            kind: "raw",
            storage_path: "owner/walkthroughs/walkthrough-1/transcripts/raw.txt",
            text: "First line. Second line. Third line.",
            created_at: "2026-07-14T11:00:00Z",
          },
        ],
        transcriptCues: [
          {
            id: "cue-1",
            recording_id: newRecording.id,
            transcript_id: "raw-speakers",
            cue_index: 0,
            start_ms: 0,
            end_ms: 12_000,
            text: "First line.",
            speaker: "A",
          },
          {
            id: "cue-2",
            recording_id: newRecording.id,
            transcript_id: "raw-speakers",
            cue_index: 1,
            start_ms: 3_000,
            end_ms: 11_000,
            text: "Second line.",
            speaker: "B",
          },
          {
            id: "cue-3",
            recording_id: newRecording.id,
            transcript_id: "raw-speakers",
            cue_index: 2,
            start_ms: 9_000,
            end_ms: 17_000,
            text: "Third line.",
            speaker: "C",
          },
        ],
        transcriptInsights: [],
        actionItems: [],
      });

      return (
        <>
          <output data-testid="visible-cues">
            {JSON.stringify(workspace.audioTab.visibleTranscriptCues)}
          </output>
          <output data-testid="recording-cues">
            {JSON.stringify(workspace.audioTab.cuesByRecording[newRecording.id] ?? [])}
          </output>
        </>
      );
    }

    render(<SpeakerHarness />);

    const expected = [
      { startMs: 0, endMs: 12_000, text: "First line.", speaker: "A" },
      { startMs: 3_000, endMs: 11_000, text: "Second line.", speaker: "B" },
      { startMs: 9_000, endMs: 17_000, text: "Third line.", speaker: "C" },
    ];
    expect(JSON.parse(screen.getByTestId("visible-cues").textContent ?? "[]")).toEqual(expected);
    expect(JSON.parse(screen.getByTestId("recording-cues").textContent ?? "[]")).toEqual(expected);
  });
});
