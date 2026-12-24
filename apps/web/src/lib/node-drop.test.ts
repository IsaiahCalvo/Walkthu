import { beforeEach, expect, it, vi } from "vitest";

const active = vi.hoisted(() => ({ find: vi.fn(async (): Promise<unknown> => null) }));
vi.mock("@/lib/active-recording", () => ({ findActiveWalkthroughRecording: active.find }));

import { nodeDroppedAtMs, saveNodeDrop } from "./node-drop";

const TAKE = "33333333-3333-4333-8333-333333333333";
const NOW = Date.parse("2026-12-24T10:30:00.000Z");

/** Answers recordings from `recordings`, and keeps every write to nodes. */
function database(recordings: Record<string, unknown>[], { hasOffsetColumn = true } = {}) {
  const writes: Record<string, unknown>[] = [];
  const asked: string[] = [];
  const supabase = {
    from: (table: string) => {
      if (table === "nodes") {
        return {
          update: (fields: Record<string, unknown>) => {
            const refused = !hasOffsetColumn && "recording_offset_ms" in fields;
            if (!refused) writes.push(fields);
            const done = Promise.resolve({ error: refused ? { code: "PGRST204" } : null });
            const query = { eq: () => query, then: done.then.bind(done) };
            return query;
          },
        };
      }
      let rows = recordings;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), query),
        is: () => query,
        lte: (_: string, value: string) => (asked.push(value), query),
        or: () => query,
        order: () => query,
        limit: async () => ({ data: rows, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      };
      return query;
    },
  };
  return { supabase: supabase as never, writes, asked };
}

const args = { userId: "user-1", walkthroughId: "walk-1", nodeId: "node-1", now: NOW };

beforeEach(() => active.find.mockResolvedValue(null));

// KAL-1005: a Node dropped with no signal took the time of its save, and lost
// its recording.
it("keeps the drop time and the device's own recording for a Node sent late", async () => {
  const db = database([{ id: TAKE, walkthrough_id: "walk-1" }]);
  const saved = await saveNodeDrop({
    ...args,
    supabase: db.supabase,
    drop: { placedAgeMs: 20 * 60_000, recordingId: TAKE, recordingOffsetMs: 184_000 },
  });
  expect(saved).toEqual({ recordingId: TAKE, droppedAtMs: 184_000 });
  expect(db.writes).toEqual([
    {
      created_during_recording_id: TAKE,
      created_at: "2026-12-24T10:10:00.000Z",
      recording_offset_ms: 184_000,
    },
  ]);
  expect(active.find).not.toHaveBeenCalled();
});

it("does not link a late Node to a recording of now when its own has no row yet", async () => {
  active.find.mockResolvedValue({ id: "another-take" });
  const db = database([]);
  const saved = await saveNodeDrop({
    ...args,
    supabase: db.supabase,
    drop: { placedAgeMs: 60_000, recordingId: TAKE, recordingOffsetMs: 5_000 },
  });
  expect(saved.recordingId).toBeNull();
  expect(db.writes).toEqual([{ created_at: "2026-12-24T10:29:00.000Z", recording_offset_ms: 5_000 }]);
});

it("finds the recording that ran when a late Node says only its time", async () => {
  active.find.mockResolvedValue({ id: "another-take" });
  const db = database([
    { id: "theirs", owner_id: "user-2", walkthrough_id: "walk-1" },
    { id: "mine", owner_id: "user-1", walkthrough_id: "walk-1" },
  ]);
  const saved = await saveNodeDrop({ ...args, supabase: db.supabase, drop: { placedAgeMs: 60_000 } });
  expect(saved.recordingId).toBe("mine");
  expect(db.asked).toEqual(["2026-12-24T10:29:00.000Z"]);
});

it("still links on a database without the offset column", async () => {
  const db = database([{ id: TAKE, walkthrough_id: "walk-1" }], { hasOffsetColumn: false });
  const saved = await saveNodeDrop({
    ...args,
    supabase: db.supabase,
    drop: { placedAgeMs: 300, recordingId: TAKE, recordingOffsetMs: 9_000 },
  });
  expect(saved).toEqual({ recordingId: TAKE, droppedAtMs: 9_000 });
  expect(db.writes).toEqual([{ created_during_recording_id: TAKE }]);
});

it("works the spot out from the times only when nothing was paused", () => {
  const recording = { started_at: "2026-12-24T10:00:00.000Z", duration_ms: 600_000, paused_duration_ms: 0 };
  const createdAt = "2026-12-24T10:03:04.000Z";
  expect(nodeDroppedAtMs({ offsetMs: null, createdAt, recording })).toBe(184_000);
  expect(
    nodeDroppedAtMs({ offsetMs: null, createdAt, recording: { ...recording, paused_duration_ms: 5_000 } }),
  ).toBeNull();
  expect(
    nodeDroppedAtMs({ offsetMs: 90_000, createdAt, recording: { ...recording, paused_duration_ms: 5_000 } }),
  ).toBe(90_000);
  expect(nodeDroppedAtMs({ offsetMs: 90_000, createdAt, recording: null })).toBeNull();
});
