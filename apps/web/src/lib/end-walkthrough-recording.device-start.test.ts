import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: vi.fn(async () => ({ walkthroughId: "walk-1" })),
}));

import {
  endWalkthroughRecording,
  MAX_DEVICE_START_LEAD_MS,
  withDeviceStart,
} from "./end-walkthrough-recording";

const ROW_START = "2026-12-02T10:00:03.177Z";

// Codex on PR 606: a slow Start stored 1,443 ms for a 4,620 ms file, because
// the length ran from the row's start, which came after the press.
describe("withDeviceStart", () => {
  const endedAt = new Date("2026-12-02T10:00:04.620Z");

  it("moves the start back to the press when the device's span is longer", () => {
    expect(withDeviceStart({ rowStartedAt: ROW_START, endedAt, deviceSpanMs: 4_620 }).toISOString()).toBe(
      "2026-12-02T10:00:00.000Z",
    );
  });

  it("keeps the row's start without a span, or with a shorter one", () => {
    for (const deviceSpanMs of [undefined, 0, -5, Number.NaN, 1_000]) {
      expect(withDeviceStart({ rowStartedAt: ROW_START, endedAt, deviceSpanMs }).toISOString()).toBe(ROW_START);
    }
  });

  it("never moves it more than the lead allows", () => {
    const start = withDeviceStart({ rowStartedAt: ROW_START, endedAt, deviceSpanMs: 60 * 60_000 });
    expect(new Date(ROW_START).getTime() - start.getTime()).toBe(MAX_DEVICE_START_LEAD_MS);
  });
});

describe("ending a take with the device's span", () => {
  let update: ReturnType<typeof vi.fn>;
  let supabase: never;

  beforeEach(() => {
    update = vi.fn(() => ({ eq: () => ({ eq: async () => ({ error: null }) }) }));
    const lookup = {
      select: () => lookup,
      eq: () => lookup,
      is: () => lookup,
      maybeSingle: async () => ({
        data: {
          id: "rec-1",
          walkthrough_id: "walk-1",
          started_at: ROW_START,
          ended_at: null,
          duration_ms: null,
          paused_at: null,
          paused_duration_ms: 0,
        },
        error: null,
      }),
    };
    supabase = { from: () => ({ ...lookup, update }) } as never;
  });

  it("stores the length and start from the press", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:05.000Z"));
    const result = await endWalkthroughRecording({
      supabase,
      userId: "user-1",
      input: { recordingId: "rec-1", endedAt: "2026-12-02T10:00:04.620Z", spanMs: 4_620 },
    });
    vi.useRealTimers();

    expect(result).toEqual({ ok: true, durationMs: 4_620 });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ duration_ms: 4_620, started_at: "2026-12-02T10:00:00.000Z" }),
    );
  });

  it("leaves the start alone without a span", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:05.000Z"));
    const result = await endWalkthroughRecording({
      supabase,
      userId: "user-1",
      input: { recordingId: "rec-1", endedAt: "2026-12-02T10:00:04.620Z" },
    });
    vi.useRealTimers();

    expect(result).toEqual({ ok: true, durationMs: 1_443 });
    expect(update.mock.calls[0]![0]).not.toHaveProperty("started_at");
  });
});
