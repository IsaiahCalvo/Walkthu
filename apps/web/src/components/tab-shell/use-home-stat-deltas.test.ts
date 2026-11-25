import { describe, expect, it } from "vitest";
import { createWalkthroughEvent } from "@/lib/walkthrough-events";
import { homeStatDeltaForEvent } from "./use-home-stat-deltas";

describe("homeStatDeltaForEvent", () => {
  it("ignores events while Home is already mounted", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.node.placed", {
          walkthroughId: "walk-1",
        }),
        "/",
      ),
    ).toBeNull();
  });

  it("maps node lifecycle events to node count deltas", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.node.placed", {
          walkthroughId: "walk-1",
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { nodesDelta: 1 } });
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.node.deleted", {
          walkthroughId: "walk-1",
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { nodesDelta: -1 } });
  });

  it("counts only photo media events", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.started", {
          walkthroughId: "walk-1",
          kind: "photo",
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { photosDelta: 1 } });
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.started", {
          walkthroughId: "walk-1",
          kind: "video",
        }),
        "/walkthroughs/walk-1",
      ),
    ).toBeNull();
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.confirmed", {
          walkthroughId: "walk-1",
          kind: "photo",
          counted: false,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { photosDelta: 1 } });
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.confirmed", {
          walkthroughId: "walk-1",
          kind: "photo",
          counted: true,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toBeNull();
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.failed", {
          walkthroughId: "walk-1",
          kind: "photo",
          counted: true,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { photosDelta: -1 } });
  });

  it("maps notes changed events to note count deltas", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.notes.changed", {
          walkthroughId: "walk-1",
          scope: "node",
          id: "node-1",
          delta: 1,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { notesDelta: 1 } });
  });

  it("maps completed recordings to audio duration deltas", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.recording.completed", {
          walkthroughId: "walk-1",
          durationMs: 1200,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { audioMsDelta: 1200 } });
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.recording.completed", {
          walkthroughId: "walk-1",
          durationMs: 0,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toBeNull();
  });

  it("maps confirmed node audio clips to audio duration deltas (#347)", () => {
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.confirmed", {
          walkthroughId: "walk-1",
          nodeId: "node-1",
          mediaId: "asset-1",
          kind: "audio",
          durationMs: 5000,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toEqual({ walkthroughId: "walk-1", delta: { audioMsDelta: 5000 } });
    expect(
      homeStatDeltaForEvent(
        createWalkthroughEvent("walkthrough.media.confirmed", {
          walkthroughId: "walk-1",
          nodeId: "node-1",
          mediaId: "asset-2",
          kind: "audio",
          durationMs: 0,
        }),
        "/walkthroughs/walk-1",
      ),
    ).toBeNull();
  });
});
