// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioRangeControls } from "./audio-range-controls";
import { ViewerActiveStateProvider } from "../viewer-active-state";

vi.mock("@/app/actions/audio-actions", () => ({
  attachNodeAudioRangeAction: vi.fn(async () => ({ ok: true, rangeId: "r-1" })),
  deleteAudioRangeAction: vi.fn(async () => ({ ok: true })),
}));

vi.mock("./use-audio-range-history", () => ({
  showAudioRangeLocally: vi.fn(),
  useRecordAudioRangeHistory: () => vi.fn(),
}));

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

function renderControls(audioRanges: Parameters<typeof AudioRangeControls>[0]["audioRanges"]) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <AudioRangeControls
        nodeId="node-1"
        activeRecording={null}
        latestCompletedRecording={completedRecording as never}
        audioRanges={audioRanges}
        audioLoaded={true}
      />
    </ViewerActiveStateProvider>,
  );
}

describe("AudioRangeControls between walks", () => {
  afterEach(() => cleanup());

  it("says how to add a range when the Node has none, instead of an empty section", () => {
    renderControls([]);
    expect(screen.getByTestId("audio-range-controls-none").textContent).toBe(
      "Start a walkthrough to attach audio to this node.",
    );
  });

  it("shows the Node's ranges and no hint when it has some", () => {
    renderControls([
      {
        id: "range-1",
        node_id: "node-1",
        recording_id: "rec-1",
        start_ms: 1_000,
        end_ms: 4_000,
      } as never,
    ]);
    expect(screen.getByTestId("audio-range-chips")).toBeTruthy();
    expect(screen.queryByTestId("audio-range-controls-none")).toBeNull();
  });
});
