// @vitest-environment jsdom
// KAL-1005: a Node dropped while the walk was recorded says when, and plays
// from there. The Audio tab had only a dead "Timestamp" button.
import { createRef, useReducer } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerModeProvider } from "../viewer-mode";
import { GlobalWorkspacePanel } from "./global-workspace-panel";
import { dropMomentOf, type DropMoment } from "./node-drop-moment";
import { PopupAudioTabPanel } from "./popup-tab-panels";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/audio-actions", () => ({
  attachNodeAudioRangeAction: vi.fn(),
  deleteAudioRangeAction: vi.fn(),
  deleteWalkthroughRecordingAction: vi.fn(),
  getSignedReadUrlForRecordingAction: vi.fn(async ({ recordingId }: { recordingId: string }) => ({
    ok: true,
    signedReadUrl: `https://files.test/${recordingId}.webm`,
  })),
}));
vi.mock("@/app/actions/recording-deletion-actions", () => ({
  listDeletedWalkthroughRecordingsAction: vi.fn(async () => ({ ok: true, recordings: [] })),
  restoreWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/app/actions/transcript-actions", () => ({
  transcribeWalkthroughAudioAction: vi.fn(),
  updateTranscriptCuesAction: vi.fn(),
}));
vi.mock("./use-global-workspace-notes", () => ({
  useGlobalWorkspaceNotes: () => ({ content: null, handleNotesChange: () => {}, conflict: null }),
}));
vi.mock("./deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null, loadNotesEditor: async () => {} }));
vi.mock("./global-workspace-pending-recordings", () => ({ GlobalWorkspacePendingRecordings: () => null }));

function take(id: string, startedAt: string, endedAt: string | null): AudioRecordingRecord {
  return {
    id,
    duration_ms: 600_000,
    storage_path: `${id}.webm`,
    started_at: startedAt,
    ended_at: endedAt,
    paused_at: null,
    paused_duration_ms: 0,
  };
}
const older = take("older", "2026-12-01T10:00:00Z", "2026-12-01T10:10:00Z");
const newer = take("newer", "2026-12-02T10:00:00Z", "2026-12-02T10:10:00Z");
const nothing = vi.fn();

function audioTab(dropMoment: DropMoment | null) {
  return (
    <PopupAudioTabPanel
      activeRecording={null}
      audioCarouselRecording={undefined}
      audioError={null}
      audioFileInputRef={createRef<HTMLInputElement>()}
      audioRanges={[]}
      audioRecording={false}
      audioUploading={false}
      clearPendingAudioPreview={nothing}
      dropMoment={dropMoment}
      hasAudio={false}
      latestCompletedRecording={newer}
      nodeAudio={[]}
      nodeId="node-1"
      onAudioDeleted={nothing}
      pendingAudioPreview={null}
      startRecording={nothing}
      stopRecording={nothing}
    />
  );
}

function Walk({ dropMoment }: { dropMoment: DropMoment | null }) {
  const [open, dispatch] = useReducer(
    (now: boolean, action: { type: string; force?: boolean }) =>
      action.type === "DRAWER_TOGGLED" ? (action.force ?? !now) : now,
    false,
  );
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "w", isActive: true }}>
      {audioTab(dropMoment)}
      <GlobalWorkspacePanel
        walkthroughId="w"
        open={open}
        notes={null}
        globalMedia={[]}
        dispatch={dispatch as never}
        audioRecordings={[older, newer]}
        latestCompletedRecording={newer}
        hasActiveRecording={false}
        transcripts={[]}
        transcriptCues={[]}
        transcriptInsights={[]}
        actionItems={[]}
        portalRootId="drop-test-rail"
      />
    </ViewerActiveStateProvider>
  );
}

describe("a Node's place in the walkthrough's audio", () => {
  const played: Array<{ src: string; at: number }> = [];

  beforeEach(() => {
    played.length = 0;
    const root = document.createElement("div");
    root.id = "drop-test-rail";
    document.body.appendChild(root);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
      played.push({ src: this.src, at: this.currentTime });
    });
  });
  afterEach(() => {
    cleanup();
    document.getElementById("drop-test-rail")?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("plays the recording it was dropped in from that moment, though a newer one exists", async () => {
    const moment = dropMomentOf(
      { created_during_recording_id: "older", droppedAtMs: 184_000 },
      [older, newer],
      null,
    );
    render(<Walk dropMoment={moment} />);
    await act(async () => {});

    fireEvent.click(screen.getByRole("button", { name: "Dropped at 3:04. Play from here" }));
    const audio = await waitFor(() => {
      const found = document.querySelector<HTMLAudioElement>('audio[src*="older"]');
      expect(found).toBeTruthy();
      return found!;
    });
    // Nothing plays until the file says how long it is.
    expect(played).toEqual([]);
    Object.defineProperty(audio, "duration", { configurable: true, value: 600 });
    await act(async () => {
      fireEvent.loadedMetadata(audio);
    });
    expect(played).toEqual([{ src: "https://files.test/older.webm", at: 184 }]);

    // Asked once, played once: coming back to the tab doesn't start it again.
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    const again = await waitFor(() => {
      const found = document.querySelector<HTMLAudioElement>("audio");
      expect(found).toBeTruthy();
      return found!;
    });
    Object.defineProperty(again, "duration", { configurable: true, value: 600 });
    await act(async () => {
      fireEvent.loadedMetadata(again);
    });
    expect(played).toHaveLength(1);
  });

  it("says the time without a button while that recording still runs", () => {
    const moment = dropMomentOf(
      { created_during_recording_id: "live", droppedAtMs: 5_000 },
      [older],
      "live",
    );
    render(audioTab(moment));
    expect(screen.getByText("Dropped at 0:05")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dropped at/ })).toBeNull();
  });

  it("knows nothing of a Node dropped outside a recording, or in one that is gone", () => {
    expect(dropMomentOf({ created_during_recording_id: null, droppedAtMs: null }, [older], null)).toBeNull();
    expect(dropMomentOf({ created_during_recording_id: "gone", droppedAtMs: 9 }, [older], null)).toBeNull();
  });

  it("has no dead Timestamp button, and asks a guest to start nothing", () => {
    render(<ViewerModeProvider value={{ mode: "readonly" } as never}>{audioTab(null)}</ViewerModeProvider>);
    expect(screen.getByText("No walkthrough audio for this node.")).toBeTruthy();
    cleanup();
    render(audioTab(null));
    expect(screen.queryByText("Timestamp")).toBeNull();
    expect(document.querySelector('[title*="Phase 5"]')).toBeNull();
    // Record and Upload stand right above and need no walkthrough.
    expect(screen.getByRole("button", { name: "Record" })).toBeTruthy();
    expect(screen.queryByText(/Start a walkthrough/)).toBeNull();
  });
});
