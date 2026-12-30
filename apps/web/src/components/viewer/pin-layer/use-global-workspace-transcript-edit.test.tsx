// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "@/app/actions/transcript-actions";
import type { TranscriptRecord } from "@/lib/walkthroughs";
import { useGlobalWorkspaceTranscriptEdit } from "./use-global-workspace-transcript-edit";

vi.mock("@/app/actions/transcript-actions", () => ({
  saveTranscriptCorrectionsForFutureAction: vi.fn(),
  updateTranscriptCuesAction: vi.fn(),
}));

const transcript: TranscriptRecord = {
  id: "transcript-1",
  recording_id: "recording-1",
  kind: "raw",
  storage_path: "raw.txt",
  text: "Original cue",
  created_at: "2026-05-29T12:01:00Z",
};

const updateTranscriptCuesMock = vi.mocked(updateTranscriptCuesAction);
const saveTranscriptCorrectionsMock = vi.mocked(
  saveTranscriptCorrectionsForFutureAction,
);

function HookHarness({
  resetKey = "recording-1:raw",
  onTranscriptSaved = vi.fn(),
  visibleTranscript = transcript,
}: {
  resetKey?: string;
  onTranscriptSaved?: Parameters<typeof useGlobalWorkspaceTranscriptEdit>[0]["onTranscriptSaved"];
  visibleTranscript?: TranscriptRecord;
}) {
  const edit = useGlobalWorkspaceTranscriptEdit({
    walkthroughId: "walkthrough-1",
    resetKey,
    visibleTranscriptRecord: visibleTranscript,
    visibleTranscriptCues: [{ startMs: 0, endMs: 1_000, text: "Original cue" }],
    onTranscriptSaved,
  });

  return (
    <div>
      <output data-testid="editing">{edit.editingTranscriptId ?? ""}</output>
      <output data-testid="cue-text">{edit.editableCues[0]?.text ?? ""}</output>
      <output data-testid="error">{edit.transcriptEditError ?? ""}</output>
      <output data-testid="status">{edit.transcriptEditStatus}</output>
      <output data-testid="save-future">
        {edit.saveCorrectionsForFuture ? "yes" : "no"}
      </output>
      <button type="button" onClick={edit.onStartTranscriptEdit}>
        Start
      </button>
      <button
        type="button"
        onClick={() =>
          edit.onTranscriptCuesChange([
            { startMs: 0.4, endMs: 999.7, text: "  Edited   cue  " },
          ])
        }
      >
        Change
      </button>
      <button
        type="button"
        onClick={() =>
          edit.onTranscriptCuesChange([{ startMs: 0, endMs: 1_000, text: "   " }])
        }
      >
        Blank
      </button>
      <button type="button" onClick={edit.onCancelTranscriptEdit}>
        Cancel
      </button>
      <button type="button" onClick={edit.onSaveTranscriptEdit}>
        Save
      </button>
      <button type="button" onClick={edit.onSaveCorrectionsForFutureChange}>
        Toggle future
      </button>
    </div>
  );
}

describe("useGlobalWorkspaceTranscriptEdit", () => {
  beforeEach(() => {
    updateTranscriptCuesMock.mockResolvedValue({
      ok: true,
      text: "Edited cue",
      revision: 2,
      storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
      updatedAt: "2026-05-29T12:02:00Z",
    });
    saveTranscriptCorrectionsMock.mockResolvedValue({
      ok: true,
      text: "Edited cue",
      revision: 2,
      storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
      updatedAt: "2026-05-29T12:02:00Z",
      savedCorrectionCount: 1,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("starts, updates, and cancels transcript editing", () => {
    render(<HookHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("editing").textContent).toBe("transcript-1");
    expect(screen.getByTestId("cue-text").textContent).toBe("Original cue");

    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByTestId("cue-text").textContent).toBe("  Edited   cue  ");
    expect(screen.getByTestId("status").textContent).toBe("idle");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("editing").textContent).toBe("");
    expect(screen.getByTestId("cue-text").textContent).toBe("");
  });

  it("normalizes and saves edited transcript cues", async () => {
    const onTranscriptSaved = vi.fn();

    render(<HookHarness onTranscriptSaved={onTranscriptSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateTranscriptCuesMock).toHaveBeenCalledWith({
        walkthroughId: "walkthrough-1",
        transcriptId: "transcript-1",
        expectedRevision: 1,
        cues: [{ startMs: 0, endMs: 1000, text: "Edited cue" }],
      });
    });
    await waitFor(() => {
      expect(onTranscriptSaved).toHaveBeenCalledWith({
        transcript,
        cues: [{ startMs: 0, endMs: 1000, text: "Edited cue" }],
        text: "Edited cue",
        revision: 2,
        storagePath: "owner/walkthroughs/walkthrough-1/transcripts/r2.txt",
        updatedAt: "2026-05-29T12:02:00Z",
      });
    });
    expect(screen.getByTestId("editing").textContent).toBe("");
    expect(screen.getByTestId("status").textContent).toBe("saved");
  });

  it("keeps blank transcript edits local and reports an error", () => {
    render(<HookHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Blank" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTranscriptCuesMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).toBe("Transcript cannot be blank.");
  });

  it("uses the explicit save-for-future action only for a cleaned transcript", async () => {
    const cleanedTranscript: TranscriptRecord = {
      ...transcript,
      kind: "cleaned",
      storage_path: "cleaned.txt",
    };
    render(<HookHarness visibleTranscript={cleanedTranscript} />);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Toggle future" }));
    expect(screen.getByTestId("save-future").textContent).toBe("yes");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(saveTranscriptCorrectionsMock).toHaveBeenCalledWith({
        walkthroughId: "walkthrough-1",
        transcriptId: "transcript-1",
        expectedRevision: 1,
        cues: [{ startMs: 0, endMs: 1000, text: "Edited cue" }],
      });
    });
    expect(updateTranscriptCuesMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("status").textContent).toBe("saved_for_future");
  });

  it("keeps what was typed in one transcript when Edit is pressed in the other", () => {
    const cleaned: TranscriptRecord = { ...transcript, id: "transcript-2", kind: "cleaned" };
    const { rerender } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    rerender(<HookHarness visibleTranscript={cleaned} />);
    expect(screen.getByTestId("editing").textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("editing").textContent).toBe("transcript-2");
    expect(screen.getByTestId("cue-text").textContent).toBe("Original cue");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    rerender(<HookHarness />);
    expect(screen.getByTestId("editing").textContent).toBe("transcript-1");
    expect(screen.getByTestId("cue-text").textContent).toBe("  Edited   cue  ");
  });

  it("resets edit state when the selected transcript context changes", async () => {
    const { rerender } = render(<HookHarness resetKey="recording-1:raw" />);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("editing").textContent).toBe("transcript-1");

    rerender(<HookHarness resetKey="recording-1:cleaned" />);

    await waitFor(() => {
      expect(screen.getByTestId("editing").textContent).toBe("");
    });
  });
});
