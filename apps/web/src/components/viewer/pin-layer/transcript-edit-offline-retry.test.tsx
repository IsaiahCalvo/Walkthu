// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { Component, type ReactNode, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranscriptCue } from "@walkthrough/shared";
import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "@/app/actions/transcript-actions";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import type { AudioRecordingRecord, TranscriptRecord } from "@/lib/walkthroughs";
import { GlobalWorkspaceAudioTab } from "./global-workspace-audio-tab";
import { useGlobalWorkspaceTranscriptEdit } from "./use-global-workspace-transcript-edit";

vi.mock("@/app/actions/transcript-actions", () => ({
  saveTranscriptCorrectionsForFutureAction: vi.fn(),
  updateTranscriptCuesAction: vi.fn(),
}));

const updateTranscriptCuesMock = vi.mocked(updateTranscriptCuesAction);
const saveTranscriptCorrectionsMock = vi.mocked(
  saveTranscriptCorrectionsForFutureAction,
);

const recording: AudioRecordingRecord = {
  id: "recording-1",
  duration_ms: 12_000,
  storage_path: "recording.webm",
  started_at: "2026-12-01T12:00:00Z",
  ended_at: "2026-12-01T12:00:12Z",
  paused_at: null,
  paused_duration_ms: 0,
};

const baseTranscript: TranscriptRecord = {
  id: "transcript-1",
  recording_id: "recording-1",
  kind: "raw",
  storage_path: "raw.txt",
  text: "Hallway door clear.",
  created_at: "2026-12-01T12:01:00Z",
};

const initialCues: TranscriptCue[] = [
  { startMs: 0, endMs: 4_200, text: "Hallway door clear.", speaker: "Speaker 1" },
];

class ViewerErrorBoundary extends Component<
  { children: ReactNode },
  { crashed: boolean }
> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch() {}

  render() {
    if (this.state.crashed) {
      return <div>Couldn’t load walkthrough</div>;
    }
    return this.props.children;
  }
}

function TranscriptEditInner({
  transcript = baseTranscript,
  onSaved = vi.fn(),
}: {
  transcript?: TranscriptRecord;
  onSaved?: Parameters<typeof useGlobalWorkspaceTranscriptEdit>[0]["onTranscriptSaved"];
}) {
  const [record, setRecord] = useState<TranscriptRecord>(transcript);
  const [cues, setCues] = useState<TranscriptCue[]>(initialCues);

  const edit = useGlobalWorkspaceTranscriptEdit({
    walkthroughId: "walkthrough-1",
    resetKey: `${recording.id}:${record.kind}`,
    visibleTranscriptRecord: record,
    visibleTranscriptCues: cues,
    onTranscriptSaved: (payload) => {
      onSaved(payload);
      setRecord((prev) => ({
        ...prev,
        text: payload.text,
        storage_path: payload.storagePath,
        ai: {
          ...(prev.ai ?? {
            generationJobId: null,
            provider: null,
            model: null,
            providerProfile: null,
            source: {
              table: null,
              id: null,
              hash: null,
              revision: null,
              updatedAt: null,
            },
            isCurrent: true,
            staleAt: null,
            supersededAt: null,
            freshness: "current",
            editedAt: null,
            editSource: null,
          }),
          revision: payload.revision,
          editedAt: payload.updatedAt,
          editSource: "user",
        },
      }));
      setCues(payload.cues);
    },
  });

  return (
    <GlobalWorkspaceAudioTab
        accountPlan="pro"
        audioCurrentMs={0}
        audioError={null}
        audioUrl={null}
        canRunTranscription={false}
        cloudAllowed
        completedRecordings={[recording]}
        confirmDeleteRecordingOpen={false}
        copyState="idle"
        copyText=""
        cuesByRecording={{}}
        deleteRecordingError={null}
        deletedRecordings={[]}
        restoringRecordingId={null}
        restoreRecordingError={null}
        sourceAudioDeleted={null}
        editableCues={edit.editableCues}
        editingTranscriptId={edit.editingTranscriptId}
        hasActiveRecording={false}
        recordingId={recording.id}
        recordingIndex={0}
        saveCorrectionsForFuture={edit.saveCorrectionsForFuture}
        savingTranscript={edit.savingTranscript}
        selectedInsight={null}
        selectedRecording={recording}
        showOriginalPolished={false}
        status="done"
        transcriptEditCanRetry={edit.transcriptEditCanRetry}
        transcriptEditError={edit.transcriptEditError}
        transcriptEditStatus={edit.transcriptEditStatus}
        transcriptTextError={null}
        transcriptView={record.kind}
        transcriptionButtonLabel={null}
        transcriptionError={null}
        transcriptionJobMessage={null}
        transcriptionUnavailableReason={null}
        transcriptionWarning={null}
        visibleTranscript={record.text ?? null}
        visibleTranscriptCues={cues}
        visibleTranscriptRecord={record}
        loadingTranscriptText={false}
        onAudioTimeUpdate={vi.fn()}
        onCancelDeleteRecording={vi.fn()}
        onCancelTranscriptEdit={edit.onCancelTranscriptEdit}
        onConfirmDeleteRecording={vi.fn()}
        onCopyMeetingNotes={vi.fn()}
        onDeleteRecordingRequest={vi.fn()}
        onNextRecording={vi.fn()}
        onPreviousRecording={vi.fn()}
        onRestoreRecording={vi.fn()}
        onRunTranscription={vi.fn()}
        onSaveCorrectionsForFutureChange={edit.onSaveCorrectionsForFutureChange}
        onSaveTranscriptEdit={edit.onSaveTranscriptEdit}
        onStartTranscriptEdit={edit.onStartTranscriptEdit}
        onTranscriptCuesChange={edit.onTranscriptCuesChange}
        onTranscriptViewChange={vi.fn()}
      />
  );
}

function TranscriptEditHarness(props: {
  transcript?: TranscriptRecord;
  onSaved?: Parameters<typeof useGlobalWorkspaceTranscriptEdit>[0]["onTranscriptSaved"];
}) {
  return (
    <ViewerErrorBoundary>
      <TranscriptEditInner {...props} />
    </ViewerErrorBoundary>
  );
}

describe("transcript edit offline failure and retry (#572)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps the editor open with the typed draft on a network drop and saves once on Retry", async () => {
    const onSaved = vi.fn();
    updateTranscriptCuesMock
      .mockRejectedValueOnce(
        new ServerActionError("Action updateTranscriptCuesAction network error.", {
          isTransportError: true,
        }),
      )
      .mockResolvedValueOnce({
        ok: true,
        text: "Door 4.2 remains blocked.",
        revision: 2,
        storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
        updatedAt: "2026-12-01T12:02:00Z",
      });

    render(<TranscriptEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, {
      target: { value: "Door 4.2 remains blocked." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Couldn't save, check your connection/i);
    expect(screen.queryByText("Couldn’t load walkthrough")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Door 4.2 remains blocked.");
    expect(onSaved).not.toHaveBeenCalled();

    const retryButton = screen.getByRole("button", { name: "Try again" });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(updateTranscriptCuesMock).toHaveBeenCalledTimes(2);
    expect(updateTranscriptCuesMock).toHaveBeenNthCalledWith(1, {
      walkthroughId: "walkthrough-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 1",
        },
      ],
    });
    expect(updateTranscriptCuesMock).toHaveBeenNthCalledWith(2, {
      walkthroughId: "walkthrough-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 1",
        },
      ],
      isRetry: true,
    });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText(/Door 4\.2 remains blocked\./)).toBeInTheDocument();
    expect(screen.getByText("Speaker 1")).toBeInTheDocument();

    // A subsequent fresh edit uses the updated revision and omits isRetry.
    updateTranscriptCuesMock.mockResolvedValueOnce({
      ok: true,
      text: "Door 4.2 cleared.",
      revision: 3,
      storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r3.txt",
      updatedAt: "2026-12-01T12:03:00Z",
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Door 4.2 cleared." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(2);
    });
    expect(updateTranscriptCuesMock).toHaveBeenNthCalledWith(3, {
      walkthroughId: "walkthrough-1",
      transcriptId: "transcript-1",
      expectedRevision: 2,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 cleared.",
          speaker: "Speaker 1",
        },
      ],
    });
  });

  it("ignores duplicate save/retry clicks while a retry is already in flight", async () => {
    const onSaved = vi.fn();
    let resolveRetry!: (value: {
      ok: true;
      text: string;
      revision: number;
      storagePath: string;
      updatedAt: string;
    }) => void;

    updateTranscriptCuesMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve;
          }),
      );

    render(<TranscriptEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Door 4.2 remains blocked." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const retryButton = await screen.findByRole("button", { name: "Try again" });
    fireEvent.click(retryButton);
    fireEvent.click(retryButton);
    fireEvent.click(screen.getByRole("button", { name: /Sav/i }));

    expect(updateTranscriptCuesMock).toHaveBeenCalledTimes(2);

    resolveRetry({
      ok: true,
      text: "Door 4.2 remains blocked.",
      revision: 2,
      storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
      updatedAt: "2026-12-01T12:02:00Z",
    });

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(updateTranscriptCuesMock).toHaveBeenCalledTimes(2);
  });

  it("keeps cleaned transcript future-correction edits open on network drop and retries once", async () => {
    const cleanedTranscript: TranscriptRecord = {
      ...baseTranscript,
      kind: "cleaned",
      storage_path: "cleaned.txt",
    };
    const onSaved = vi.fn();
    saveTranscriptCorrectionsMock
      .mockRejectedValueOnce(
        new ServerActionError(
          "Action saveTranscriptCorrectionsForFutureAction network error.",
          { isTransportError: true },
        ),
      )
      .mockResolvedValueOnce({
        ok: true,
        text: "Door 4.2 remains blocked.",
        revision: 2,
        storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
        updatedAt: "2026-12-01T12:02:00Z",
        savedCorrectionCount: 1,
      });

    render(<TranscriptEditHarness transcript={cleanedTranscript} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Door 4.2 remains blocked." },
    });
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Use word and phrase corrections in future transcripts",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Couldn't save, check your connection/i);
    expect(screen.getByRole("textbox")).toHaveValue("Door 4.2 remains blocked.");
    expect(
      screen.getByRole("checkbox", {
        name: "Use word and phrase corrections in future transcripts",
      }),
    ).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(saveTranscriptCorrectionsMock).toHaveBeenCalledTimes(2);
    expect(updateTranscriptCuesMock).not.toHaveBeenCalled();
  });

  it("preserves online saves with decimals and speaker labels", async () => {
    const onSaved = vi.fn();
    updateTranscriptCuesMock.mockResolvedValueOnce({
      ok: true,
      text: "Door 4.2 remains blocked.",
      revision: 2,
      storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
      updatedAt: "2026-12-01T12:02:00Z",
    });

    render(<TranscriptEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Door 4.2 remains blocked." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(updateTranscriptCuesMock).toHaveBeenCalledWith({
      walkthroughId: "walkthrough-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 1",
        },
      ],
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/Door 4\.2 remains blocked\./)).toBeInTheDocument();
    expect(screen.getByText("Speaker 1")).toBeInTheDocument();
  });
});
