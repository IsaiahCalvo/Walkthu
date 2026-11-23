import { describe, expect, it } from "vitest";
import {
  STALE_RECORDING_MS,
  endStaleRecordings,
  isLiveRecording,
  staleRecordingEnd,
} from "./stale-recordings";

const NOW = new Date("2026-11-23T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

describe("isLiveRecording", () => {
  it("counts an open take under three hours as going", () => {
    expect(isLiveRecording({ started_at: hoursAgo(2.9), ended_at: null }, NOW)).toBe(true);
  });
  it("treats an open take three hours or older as ended", () => {
    expect(isLiveRecording({ started_at: hoursAgo(3), ended_at: null }, NOW)).toBe(false);
  });
  it("never counts an ended take", () => {
    expect(isLiveRecording({ started_at: hoursAgo(0.1), ended_at: hoursAgo(0) }, NOW)).toBe(false);
  });
});

describe("staleRecordingEnd", () => {
  it("closes an unpaused take at the three-hour mark", () => {
    const end = staleRecordingEnd(
      { started_at: hoursAgo(5), paused_at: null, paused_duration_ms: 0 },
      NOW,
    );
    expect(end.endedAt.toISOString()).toBe(hoursAgo(2));
    expect(end.durationMs).toBe(STALE_RECORDING_MS);
  });
  it("closes a paused take at its pause, keeping earlier pauses out", () => {
    const end = staleRecordingEnd(
      { started_at: hoursAgo(5), paused_at: hoursAgo(4), paused_duration_ms: 600_000 },
      NOW,
    );
    expect(end.endedAt.toISOString()).toBe(hoursAgo(4));
    expect(end.pausedDurationMs).toBe(600_000);
    expect(end.durationMs).toBe(3600_000 - 600_000);
  });
});

function fakeAdmin(rows: unknown[], failUpdate = false) {
  const calls: { filters: [string, unknown][]; updates: { values: unknown; filters: [string, unknown][] }[] } = {
    filters: [],
    updates: [],
  };
  const select = {
    is(column: string, value: null) {
      calls.filters.push([`is:${column}`, value]);
      return select;
    },
    lt(column: string, value: string) {
      calls.filters.push([`lt:${column}`, value]);
      return select;
    },
    eq(column: string, value: string) {
      calls.filters.push([`eq:${column}`, value]);
      return select;
    },
    order() {
      return select;
    },
    limit: async () => ({ data: rows, error: null }),
  };
  const admin = {
    from() {
      return {
        select: () => select,
        update(values: unknown) {
          const entry = { values, filters: [] as [string, unknown][] };
          calls.updates.push(entry);
          const update = {
            eq(column: string, value: string) {
              entry.filters.push([`eq:${column}`, value]);
              return update;
            },
            is: async (column: string, value: null) => {
              entry.filters.push([`is:${column}`, value]);
              return { error: failUpdate ? new Error("nope") : null };
            },
          };
          return update;
        },
      };
    },
  };
  return { admin, calls };
}

describe("endStaleRecordings", () => {
  it("ends only takes older than three hours, and only while still open", async () => {
    const { admin, calls } = fakeAdmin([
      { id: "r1", started_at: hoursAgo(4), paused_at: null, paused_duration_ms: 0 },
    ]);
    const totals = await endStaleRecordings(admin as never, { walkthroughId: "w1", now: NOW });
    expect(totals).toEqual({ found: 1, ended: 1, failed: 0 });
    expect(calls.filters).toContainEqual(["lt:started_at", hoursAgo(3)]);
    expect(calls.filters).toContainEqual(["is:ended_at", null]);
    expect(calls.filters).toContainEqual(["eq:walkthrough_id", "w1"]);
    expect(calls.updates[0]?.values).toMatchObject({
      ended_at: hoursAgo(1),
      duration_ms: STALE_RECORDING_MS,
      paused_at: null,
    });
    expect(calls.updates[0]?.filters).toEqual([
      ["eq:id", "r1"],
      ["is:ended_at", null],
    ]);
  });

  it("counts a failed update", async () => {
    const { admin } = fakeAdmin(
      [{ id: "r1", started_at: hoursAgo(4), paused_at: null, paused_duration_ms: 0 }],
      true,
    );
    await expect(endStaleRecordings(admin as never, { now: NOW })).resolves.toEqual({
      found: 1,
      ended: 0,
      failed: 1,
    });
  });
});
