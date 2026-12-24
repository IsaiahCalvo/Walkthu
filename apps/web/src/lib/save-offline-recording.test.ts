import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: access.authorize }));

import { saveOfflineRecording } from "./save-offline-recording";

const ID = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-02T02:00:00.000Z");

function fakeSupabase(existing: Record<string, unknown> | null = null) {
  const insert = vi.fn(async () => ({ error: null }));
  const maybeSingle = vi.fn(async () => ({ data: existing, error: null }));
  // The Nodes dropped during the take, linked once its row is in (KAL-1005).
  const linked = { fields: null as unknown, filters: [] as unknown[][] };
  const link = {
    eq: (...args: unknown[]) => (linked.filters.push(args), link),
    is: (...args: unknown[]) => (linked.filters.push(args), link),
    gte: (...args: unknown[]) => (linked.filters.push(args), link),
    lte: async (...args: unknown[]) => (linked.filters.push(args), { error: null }),
  };
  const supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle }) }),
      insert,
      update: (fields: unknown) => ((linked.fields = fields), link),
    }),
  };
  return { supabase: supabase as never, insert, linked };
}

beforeEach(() => {
  access.authorize.mockResolvedValue({ walkthroughId: "walk-1", organizationId: "org-1" });
});

// #571: the row for a take recorded with no connection goes in already ended.
describe("saveOfflineRecording", () => {
  it("adds an ended row with the device's times and pauses", async () => {
    const { supabase, insert } = fakeSupabase();
    const result = await saveOfflineRecording({
      supabase,
      userId: "user-1",
      now: NOW,
      input: {
        walkthroughId: "walk-1",
        recordingId: ID,
        startedAt: "2026-12-02T01:00:00.000Z",
        endedAt: "2026-12-02T01:05:00.000Z",
        pausedDurationMs: 30_000,
      },
    });
    expect(result).toEqual({ ok: true, durationMs: 270_000 });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ID,
        owner_id: "user-1",
        organization_id: "org-1",
        walkthrough_id: "walk-1",
        started_at: "2026-12-02T01:00:00.000Z",
        ended_at: "2026-12-02T01:05:00.000Z",
        duration_ms: 270_000,
        paused_duration_ms: 30_000,
      }),
    );
  });

  it("links the person's own Nodes dropped during it, and no others", async () => {
    const { supabase, linked } = fakeSupabase();
    await saveOfflineRecording({
      supabase,
      userId: "user-1",
      now: NOW,
      input: {
        walkthroughId: "walk-1",
        recordingId: ID,
        startedAt: "2026-12-02T01:00:00.000Z",
        endedAt: "2026-12-02T01:05:00.000Z",
        pausedDurationMs: 0,
      },
    });
    expect(linked.fields).toEqual({ created_during_recording_id: ID });
    expect(linked.filters).toEqual([
      ["walkthrough_id", "walk-1"],
      ["owner_id", "user-1"],
      ["created_during_recording_id", null],
      ["deleted_at", null],
      ["created_at", "2026-12-02T00:59:58.000Z"],
      ["created_at", "2026-12-02T01:05:02.000Z"],
    ]);
  });

  it("keeps the times sane and the pause inside the take", async () => {
    const { supabase, insert } = fakeSupabase();
    await saveOfflineRecording({
      supabase,
      userId: "user-1",
      now: NOW,
      input: {
        walkthroughId: "walk-1",
        recordingId: ID,
        startedAt: "2026-12-02T01:59:00.000Z",
        endedAt: "2026-12-03T00:00:00.000Z",
        pausedDurationMs: 999_999_999,
      },
    });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ ended_at: NOW.toISOString(), paused_duration_ms: 60_000, duration_ms: 0 }),
    );
  });

  it("returns the stored row on a second try, and refuses someone else's", async () => {
    const mine = fakeSupabase({ walkthrough_id: "walk-1", owner_id: "user-1", duration_ms: 5_000 });
    const input = { walkthroughId: "walk-1", recordingId: ID, startedAt: "", endedAt: "", pausedDurationMs: 0 };
    expect(await saveOfflineRecording({ supabase: mine.supabase, userId: "user-1", now: NOW, input })).toEqual({
      ok: true,
      durationMs: 5_000,
    });
    expect(mine.insert).not.toHaveBeenCalled();
    const theirs = fakeSupabase({ walkthrough_id: "walk-1", owner_id: "user-2", duration_ms: 5_000 });
    expect((await saveOfflineRecording({ supabase: theirs.supabase, userId: "user-1", now: NOW, input })).ok).toBe(false);
  });

  it("refuses a made-up id or a walk it can't write to", async () => {
    const { supabase } = fakeSupabase();
    const base = { walkthroughId: "walk-1", startedAt: "", endedAt: "", pausedDurationMs: 0 };
    expect((await saveOfflineRecording({ supabase, userId: "u", input: { ...base, recordingId: "x" } })).ok).toBe(false);
    access.authorize.mockResolvedValue(null);
    expect((await saveOfflineRecording({ supabase, userId: "u", input: { ...base, recordingId: ID } })).ok).toBe(false);
  });
});
