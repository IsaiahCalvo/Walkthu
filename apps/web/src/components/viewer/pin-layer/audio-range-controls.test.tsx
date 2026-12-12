// @vitest-environment jsdom

import { createRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachNodeAudioRangeAction } from "@/app/actions/audio-actions";
import { AudioRangeControls } from "./audio-range-controls";
import { PopupAudioTabPanel } from "./popup-tab-panels";
import { ViewerActiveStateProvider } from "../viewer-active-state";

vi.mock("@/app/actions/audio-actions", () => ({
  attachNodeAudioRangeAction: vi.fn(async () => ({ ok: true, rangeId: "r-1" })),
  deleteAudioRangeAction: vi.fn(async () => ({ ok: true })),
}));

vi.mock("./use-audio-range-history", () => ({
  showAudioRangeLocally: vi.fn(),
  useRecordAudioRangeHistory: () => vi.fn(),
}));

describe("AudioRangeControls loading state (#395)", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows a loading status while full walkthrough details are still hydrating", () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <AudioRangeControls
          nodeId="node-1"
          activeRecording={null}
          latestCompletedRecording={null}
          audioRanges={[]}
          audioLoaded={false}
        />
      </ViewerActiveStateProvider>,
    );

    expect(screen.getByTestId("audio-range-controls-loading").textContent).toContain(
      "Loading audio",
    );
    expect(screen.queryByTestId("audio-range-controls-empty")).toBeNull();
  });

  it("shows the empty state once full details have loaded with no recordings", () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <AudioRangeControls
          nodeId="node-1"
          activeRecording={null}
          latestCompletedRecording={null}
          audioRanges={[]}
          audioLoaded={true}
        />
      </ViewerActiveStateProvider>,
    );

    expect(screen.getByTestId("audio-range-controls-empty").textContent).toContain(
      "Start a walkthrough to attach audio to this node.",
    );
    expect(screen.queryByTestId("audio-range-controls-loading")).toBeNull();
  });

  it("shows a loading status in PopupAudioTabPanel while per-node audio hydrates even when a walkthrough recording exists (#395)", () => {
    const completedRecording = {
      id: "rec-1",
      duration_ms: 12_000,
      storage_path: "audio/rec-1.webm",
      started_at: "2026-11-25T10:00:00Z",
      ended_at: "2026-11-25T10:00:12Z",
      paused_at: null,
      paused_duration_ms: 0,
      signedUrl: null,
    };

    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <PopupAudioTabPanel
          activeRecording={null}
          audioCarouselRecording={undefined}
          audioError={null}
          audioFileInputRef={createRef<HTMLInputElement>()}
          audioRanges={[]}
          audioLoaded={false}
          audioRecording={false}
          audioUploading={false}
          clearPendingAudioPreview={vi.fn()}
          hasAudio={false}
          latestCompletedRecording={completedRecording}
          nodeAudio={[]}
          nodeId="node-1"
          onAudioDeleted={vi.fn()}
          onSeekToNode={vi.fn()}
          pendingAudioPreview={null}
          startRecording={vi.fn()}
          stopRecording={vi.fn()}
        />
      </ViewerActiveStateProvider>,
    );

    expect(screen.getByTestId("popup-audio-loading").textContent).toContain(
      "Loading audio",
    );
  });
});

describe("AudioRangeControls node change", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const startedAt = "2026-12-12T10:00:00.000Z";
  const activeRecording = {
    id: "rec-1",
    duration_ms: 0,
    storage_path: null,
    started_at: startedAt,
    ended_at: null,
    paused_at: null,
    paused_duration_ms: 0,
    signedUrl: null,
  };

  function renderForNode(nodeId: string) {
    return (
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <AudioRangeControls
          nodeId={nodeId}
          activeRecording={activeRecording as never}
          latestCompletedRecording={null}
          audioRanges={[]}
          audioLoaded={true}
        />
      </ViewerActiveStateProvider>
    );
  }

  it("drops an unfinished range when nodeId changes so End cannot save onto the next Node", async () => {
    const attach = vi.mocked(attachNodeAudioRangeAction);
    attach.mockClear();
    const startedAtMs = Date.parse(startedAt);
    let nowMs = startedAtMs + 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => nowMs);

    const { rerender } = render(renderForNode("node-1"));
    fireEvent.click(screen.getByTestId("audio-range-toggle"));
    expect(screen.getByTestId("audio-range-toggle").textContent).toContain(
      "End Audio Range",
    );

    nowMs = startedAtMs + 5_000;
    rerender(renderForNode("node-2"));
    expect(screen.getByTestId("audio-range-toggle").textContent).toContain(
      "Mark Audio Range",
    );

    nowMs = startedAtMs + 6_000;
    fireEvent.click(screen.getByTestId("audio-range-toggle"));
    nowMs = startedAtMs + 8_000;
    fireEvent.click(screen.getByTestId("audio-range-toggle"));

    await waitFor(() => {
      expect(attach).toHaveBeenCalledWith({
        recordingId: "rec-1",
        nodeId: "node-2",
        startMs: 6_000,
        endMs: 8_000,
      });
    });
  });
});
