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
});
