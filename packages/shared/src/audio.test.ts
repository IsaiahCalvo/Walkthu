import { describe, expect, it } from "vitest";
import { buildAudioRange, captureWindowForTimestamp } from "./audio";

describe("audio timestamp helpers", () => {
  it("builds node audio ranges against the master recording timeline", () => {
    expect(
      buildAudioRange({
        walkthroughId: "walkthrough-1",
        nodeId: "node-1",
        recordingId: "recording-1",
        startMs: 12_000,
        endMs: 18_500,
      }),
    ).toMatchObject({
      walkthroughId: "walkthrough-1",
      nodeId: "node-1",
      recordingId: "recording-1",
      startMs: 12_000,
      endMs: 18_500,
      durationMs: 6_500,
    });
  });

  it("clamps photo context windows to the available master recording duration", () => {
    expect(
      captureWindowForTimestamp({
        capturedAtMs: 3_000,
        recordingDurationMs: 10_000,
        beforeMs: 5_000,
        afterMs: 2_000,
      }),
    ).toEqual({ startMs: 0, endMs: 5_000, durationMs: 5_000 });
  });
});
