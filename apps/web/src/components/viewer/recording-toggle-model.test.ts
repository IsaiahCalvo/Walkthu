import { describe, expect, it } from "vitest";
import {
  displayedRecordingLevel,
  elapsedRecordingMs,
  formatElapsed,
  optimisticCompletedRecording,
} from "./recording-toggle-model";

describe("recording toggle model", () => {
  it("formats elapsed recording time", () => {
    expect(formatElapsed(-1)).toBe("0:00");
    expect(formatElapsed(9_999)).toBe("0:09");
    expect(formatElapsed(61_000)).toBe("1:01");
    expect(formatElapsed(3_661_000)).toBe("1:01:01");
  });

  it("subtracts completed and active pauses from elapsed time", () => {
    expect(
      elapsedRecordingMs({
        startedAtMs: 1_000,
        pausedAccumMs: 2_000,
        pauseStartedAtMs: 8_000,
        nowMs: 10_000,
      }),
    ).toBe(5_000);
    expect(
      elapsedRecordingMs({
        startedAtMs: null,
        pausedAccumMs: 2_000,
        pauseStartedAtMs: 8_000,
        nowMs: 10_000,
      }),
    ).toBe(0);
  });

  it("mutes displayed mic level while paused", () => {
    expect(displayedRecordingLevel({ micLevel: 0.6, isPaused: false })).toBe(0.6);
    expect(displayedRecordingLevel({ micLevel: 0.6, isPaused: true })).toBe(0);
  });

  it("builds the optimistic completed recording handed to the viewer", () => {
    expect(
      optimisticCompletedRecording({
        id: "recording-1",
        storagePath: "recording-1.webm",
        startedAt: "2026-05-29T12:00:00.000Z",
        endedAt: "2026-05-29T12:05:00.000Z",
        durationMs: 300_000,
      }),
    ).toEqual({
      id: "recording-1",
      storage_path: "recording-1.webm",
      started_at: "2026-05-29T12:00:00.000Z",
      ended_at: "2026-05-29T12:05:00.000Z",
      duration_ms: 300_000,
      paused_at: null,
      paused_duration_ms: 0,
    });
  });
});
