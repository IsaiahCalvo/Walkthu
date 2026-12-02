import { describe, expect, it } from "vitest";
import { endStaleRecordings, isLiveRecording, staleRecordingEnd } from "./stale-recordings";

// #599: the 3-hour backstop measured from Start in wall time, pauses
// included, so it closed takes that were still going.

const NOW = new Date("2026-12-02T03:00:00.000Z");
const at = (hhmm: string) => `2026-12-02T${hhmm}:00.000Z`;
const HOUR = 3600_000;

describe("a take with pauses in it", () => {
  // Start 00:00, talk to 00:30, pause to 02:30, resume: still recording at 03:00.
  const resumed = { started_at: at("00:00"), ended_at: null, paused_at: null, paused_duration_ms: 2 * HOUR };

  it("is still going at 03:00 when it has recorded one hour", () => {
    expect(isLiveRecording(resumed, NOW)).toBe(true);
  });

  it("is left open by the cleanup", async () => {
    const updates: unknown[] = [];
    const select = {
      is: () => select,
      lt: () => select,
      eq: () => select,
      order: () => select,
      limit: async () => ({ data: [{ id: "r1", ...resumed }], error: null }),
    };
    const admin = {
      from: () => ({
        select: () => select,
        update: (values: unknown) => {
          updates.push(values);
          return { eq: () => ({ is: async () => ({ error: null }) }) };
        },
      }),
    };
    await expect(endStaleRecordings(admin as never, { now: NOW })).resolves.toEqual({ found: 0, ended: 0, failed: 0 });
    expect(updates).toEqual([]);
  });

  it("stays going while paused for less than three hours", () => {
    expect(
      isLiveRecording({ started_at: at("00:00"), ended_at: null, paused_at: at("00:30"), paused_duration_ms: 0 }, NOW),
    ).toBe(true);
  });

  it("ends at its pause once paused for three hours", () => {
    const row = { started_at: at("00:00"), ended_at: null, paused_at: at("00:00"), paused_duration_ms: 0 };
    expect(isLiveRecording(row, new Date(at("03:00")))).toBe(false);
  });

  it("is closed where it reached three hours recorded, pauses left out", () => {
    const end = staleRecordingEnd(
      { started_at: at("00:00"), paused_at: null, paused_duration_ms: 2 * HOUR },
      new Date("2026-12-02T06:00:00.000Z"),
    );
    expect(end.endedAt.toISOString()).toBe(at("05:00"));
    expect(end.durationMs).toBe(3 * HOUR);
  });
});
