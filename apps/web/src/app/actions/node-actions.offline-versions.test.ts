import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import { deleteNodeAction, updateNodeAction } from "./node-actions";
import { nodeMovedSince } from "@/lib/node-change-conflict";

type Row = Record<string, unknown> & { id: string };

/** In-memory tables that apply the eq/is/gt filters the actions chain. */
function createStore(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const run = () => {
        const rows = (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
        if (patch) for (const row of rows) Object.assign(row, patch);
        return rows;
      };
      const builder = {
        select: () => builder,
        limit: () => builder,
        update: (next: Record<string, unknown>) => ((patch = next), builder),
        eq: (col: string, value: unknown) => (filters.push((row) => row[col] === value), builder),
        is: (col: string, value: unknown) => (filters.push((row) => (row[col] ?? null) === value), builder),
        gt: (col: string, value: string) => (filters.push((row) => String(row[col]) > value), builder),
        single: async () => {
          const rows = run();
          return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: "not one row" } };
        },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
          Promise.resolve({ data: run(), error: null }).then(resolve),
      };
      return builder;
    },
  };
}

const NOW = new Date("2026-12-02T15:00:00.000Z");
let tables: Record<string, Row[]>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.authorizeWalkthroughAction.mockResolvedValue({ walkthroughId: "walk-1" });
  tables = {
    nodes: [{
      id: "n1", walkthrough_id: "walk-1", floor_id: "f1", page_index: 0,
      x_pct: 0.8, y_pct: 0.9, deleted_at: null, updated_at: "2026-12-02T14:50:00.000Z",
    }],
    notes: [],
    media_assets: [],
    audio_ranges: [],
  };
  mocks.createClient.mockResolvedValue(createStore(tables));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// #610: an offline move or delete replaced newer work from another device.
describe("a move kept offline", () => {
  it("is refused when the Node was moved elsewhere meanwhile, and says where it is", async () => {
    const result = await updateNodeAction({ nodeId: "n1", xPct: 0.2, yPct: 0.3, expected: { xPct: 0.5, yPct: 0.5 } });

    expect(result).toEqual({
      ok: false,
      reason: "This Node was moved on another device, so your move wasn't saved.",
      movedTo: { pageIndex: 0, xPct: 0.8, yPct: 0.9, floorId: "f1" },
    });
    expect(tables.nodes[0]).toMatchObject({ x_pct: 0.8, y_pct: 0.9 });
  });

  it("lands when an earlier send already put the Node there and only its answer was lost", async () => {
    const result = await updateNodeAction({ nodeId: "n1", xPct: 0.8, yPct: 0.9, expected: { xPct: 0.5, yPct: 0.5 } });

    expect(result.ok).toBe(true);
  });

  it("lands when the Node is still where this device saw it", async () => {
    const result = await updateNodeAction({ nodeId: "n1", xPct: 0.2, yPct: 0.3, expected: { xPct: 0.8, yPct: 0.9 } });

    expect(result.ok).toBe(true);
    expect(tables.nodes[0]).toMatchObject({ x_pct: 0.2, y_pct: 0.3 });
  });
});

// #1026: the last Tag won and the other person was never told.
describe("a Tag typed over a Tag", () => {
  beforeEach(() => {
    tables.nodes[0]!.title = "Theirs";
  });

  it("is refused when someone else changed it meanwhile, and says what it is now", async () => {
    expect(await updateNodeAction({ nodeId: "n1", title: "Mine", expected: { title: "Before" } })).toMatchObject({
      ok: false,
      renamedTo: "Theirs",
    });
    expect(tables.nodes[0]).toMatchObject({ title: "Theirs" });
  });

  it("lands on the Tag this device saw, on the same Tag, and from an app that sends no Tag to compare", async () => {
    expect((await updateNodeAction({ nodeId: "n1", title: "Theirs ", expected: { title: "Before" } })).ok).toBe(true);
    expect((await updateNodeAction({ nodeId: "n1", title: "Mine", expected: { title: " Theirs" } })).ok).toBe(true);
    expect((await updateNodeAction({ nodeId: "n1", title: "Later" })).ok).toBe(true);
    expect(tables.nodes[0]).toMatchObject({ title: "Later" });
  });
});

describe("a delete kept offline", () => {
  it("keeps the Node when a photo was added after the delete was made", async () => {
    tables.media_assets!.push({
      id: "photo-b", node_id: "n1", walkthrough_id: "walk-1", deleted_at: null, updated_at: "2026-12-02T14:58:00.000Z",
    });

    // Made 5 minutes ago, by the device's clock.
    const result = await deleteNodeAction({ nodeId: "n1", queuedAgeMs: 5 * 60_000 });

    expect(result).toEqual({
      ok: false,
      reason: "This Node changed after you deleted it offline, so it was kept.",
      changedSince: true,
    });
    expect(tables.nodes[0]!.deleted_at).toBeNull();
    expect(tables.media_assets![0]!.deleted_at).toBeNull();
  });

  it("deletes when nothing changed since it was made", async () => {
    tables.notes!.push({
      id: "note-a", node_id: "n1", walkthrough_id: "walk-1", deleted_at: null, updated_at: "2026-12-02T14:40:00.000Z",
    });

    const result = await deleteNodeAction({ nodeId: "n1", queuedAgeMs: 5 * 60_000 });

    expect(result).toEqual({ ok: true });
    expect(tables.nodes[0]!.deleted_at).toBe(NOW.toISOString());
    expect(tables.notes![0]!.deleted_at).toBe(NOW.toISOString());
  });
});

describe("nodeMovedSince", () => {
  const current = { page_index: 0, x_pct: 0.25, y_pct: 0.5, floor_id: "f1" };

  it("compares only the fields it is given", () => {
    expect(nodeMovedSince({ xPct: 0.25, yPct: 0.5 }, current)).toBe(false);
    expect(nodeMovedSince({}, current)).toBe(false);
    expect(nodeMovedSince({ xPct: 0.26 }, current)).toBe(true);
    expect(nodeMovedSince({ pageIndex: 1 }, current)).toBe(true);
    expect(nodeMovedSince({ floorId: "f2" }, current)).toBe(true);
  });
});

// KAL-977: the device drops a waiting change on a refusal, so a database that
// didn't answer must not read as "Node not found."
describe("a save while the database doesn't answer", () => {
  it("fails, so the device keeps the change", async () => {
    const trouble = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
    const store = createStore(tables);
    mocks.createClient.mockResolvedValue({
      from(table: string) {
        const builder = store.from(table);
        builder.single = async () => trouble as never;
        builder.maybeSingle = async () => trouble as never;
        return builder;
      },
    });
    await expect(updateNodeAction({ nodeId: "n1", xPct: 0.2, yPct: 0.3 })).rejects.toThrow();
    await expect(deleteNodeAction({ nodeId: "n1" })).rejects.toThrow();
  });
});
