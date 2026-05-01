import { describe, expect, it } from "vitest";
import {
  computePausedDurationMs,
  computeRecordingDurationMs,
  deriveRecordingLifecycleState,
} from "./recording-lifecycle";

describe("recording lifecycle", () => {
  it("marks an active recording with paused_at as paused", () => {
    expect(
      deriveRecordingLifecycleState({
        recordingId: "rec-1",
        endedAt: null,
        pausedAt: "2026-05-01T12:05:00.000Z",
      }),
    ).toBe("paused");
  });

  it("adds the current pause interval when resuming", () => {
    expect(
      computePausedDurationMs({
        existingPausedDurationMs: 1_000,
        pausedAt: "2026-05-01T12:00:00.000Z",
        now: new Date("2026-05-01T12:00:05.000Z"),
      }),
    ).toBe(6_000);
  });

  it("subtracts paused time from final duration", () => {
    expect(
      computeRecordingDurationMs({
        startedAt: "2026-05-01T12:00:00.000Z",
        endedAt: new Date("2026-05-01T12:01:00.000Z"),
        pausedDurationMs: 20_000,
      }),
    ).toBe(40_000);
  });
});
