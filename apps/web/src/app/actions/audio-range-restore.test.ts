import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: vi.fn(async () => ({
    walkthroughId: "w1",
    organizationId: "o1",
  })),
}));

type Row = Record<string, unknown> | null;
const rows = vi.hoisted(() => ({
  range: null as Row,
  node: null as Row,
  recording: null as Row,
  updates: [] as Array<Record<string, unknown>>,
}));

function query(table: string) {
  const q = {
    select: () => q,
    eq: () => q,
    is: () => q,
    maybeSingle: async () => ({
      data:
        table === "audio_ranges"
          ? rows.range
          : table === "nodes"
            ? rows.node
            : rows.recording,
      error: null,
    }),
    update: (patch: Record<string, unknown>) => {
      rows.updates.push(patch);
      return q;
    },
    then: (resolve: (value: unknown) => unknown) => resolve({ error: null }),
  };
  return q;
}

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ from: query }),
}));

import { restoreAudioRangeAction } from "./audio-actions";

const deletedRange = {
  walkthrough_id: "w1",
  recording_id: "rec",
  node_id: "n1",
  deleted_at: "2026-11-13T00:00:00Z",
};

beforeEach(() => {
  rows.range = deletedRange;
  rows.node = { id: "n1" };
  rows.recording = { id: "rec" };
  rows.updates = [];
});

describe("restoreAudioRangeAction", () => {
  it("clears the tombstone", async () => {
    expect(await restoreAudioRangeAction({ rangeId: "r1" })).toEqual({ ok: true });
    expect(rows.updates).toEqual([{ deleted_at: null }]);
  });

  it("refuses when the node is gone", async () => {
    rows.node = null;
    expect(await restoreAudioRangeAction({ rangeId: "r1" })).toEqual({
      ok: false,
      reason: "The node was deleted.",
    });
    expect(rows.updates).toEqual([]);
  });

  it("refuses when the recording is gone", async () => {
    rows.recording = null;
    const result = await restoreAudioRangeAction({ rangeId: "r1" });
    expect(result.ok).toBe(false);
    expect(rows.updates).toEqual([]);
  });

  it("is a no-op for a live range", async () => {
    rows.range = { ...deletedRange, deleted_at: null };
    expect(await restoreAudioRangeAction({ rangeId: "r1" })).toEqual({ ok: true });
    expect(rows.updates).toEqual([]);
  });
});
