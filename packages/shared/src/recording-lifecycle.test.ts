import { describe, expect, it } from "vitest";
import {
  clampedRecordingEnd,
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

  // KAL-684: a recording stopped offline is ended later with Stop's time.
  it("ends a recording at the time Stop was pressed, kept between start and now", () => {
    const startedAt = "2026-05-01T12:00:00.000Z";
    const now = new Date("2026-05-01T13:00:00.000Z");
    expect(
      clampedRecordingEnd({ requested: "2026-05-01T12:10:00.000Z", startedAt, now }).toISOString(),
    ).toBe("2026-05-01T12:10:00.000Z");
    expect(
      clampedRecordingEnd({ requested: "2026-05-01T14:00:00.000Z", startedAt, now }).toISOString(),
    ).toBe(now.toISOString());
    expect(
      clampedRecordingEnd({ requested: "2026-05-01T11:00:00.000Z", startedAt, now }).toISOString(),
    ).toBe(startedAt);
    expect(clampedRecordingEnd({ requested: "not a time", startedAt, now }).toISOString()).toBe(
      now.toISOString(),
    );
    expect(clampedRecordingEnd({ startedAt, now }).toISOString()).toBe(now.toISOString());
  });
});
