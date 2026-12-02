import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import { deleteNodeAction, restoreNodeAction } from "./node-actions";

type Row = Record<string, unknown> & { id: string; deleted_at: string | null };

/**
 * A tiny in-memory table store that applies the eq/is filters the actions
 * chain, so a delete followed by an undo runs against real row state.
 */
function createStore(tables: Record<string, Row[]>) {
  return {
    tables,
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const matching = () =>
        (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
      const run = () => {
        const rows = matching();
        if (patch) for (const row of rows) Object.assign(row, patch);
        return rows;
      };
      const builder = {
        select: () => builder,
        update: (next: Record<string, unknown>) => {
          patch = next;
          return builder;
        },
        eq: (col: string, value: unknown) => {
          filters.push((row) => row[col] === value);
          return builder;
        },
        is: (col: string, value: unknown) => {
          filters.push((row) => (row[col] ?? null) === value);
          return builder;
        },
        single: async () => {
          const rows = run();
          return rows.length === 1
            ? { data: rows[0], error: null }
            : { data: null, error: { message: "not one row" } };
        },
        maybeSingle: async () => {
          const rows = run();
          return { data: rows[0] ?? null, error: null };
        },
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
          Promise.resolve({ data: run(), error: null }).then(resolve),
      };
      return builder;
    },
  };
}

describe("undo of a Node deletion", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("keeps a photo removed before the deletion removed", async () => {
    const removedEarlier = "2026-12-01T09:00:00.000Z";
    const store = createStore({
      nodes: [
        {
          id: "node-1",
          walkthrough_id: "walk-1",
          deleted_at: null,
          updated_at: "2026-12-01T08:00:00.000Z",
        },
      ],
      notes: [],
      audio_ranges: [],
      media_assets: [
        {
          id: "photo-removed",
          node_id: "node-1",
          walkthrough_id: "walk-1",
          deleted_at: removedEarlier,
        },
        {
          id: "photo-kept",
          node_id: "node-1",
          walkthrough_id: "walk-1",
          deleted_at: null,
        },
      ],
    });
    mocks.requireUser.mockResolvedValue({ id: "member-1" });
    mocks.createClient.mockResolvedValue(store);
    mocks.authorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: "org-1",
      actorId: "member-1",
      canRead: true,
      canWrite: true,
      canManage: false,
    });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T10:00:00.000Z"));

    await expect(deleteNodeAction({ nodeId: "node-1" })).resolves.toEqual({
      ok: true,
    });

    const media = store.tables.media_assets;
    expect(media.find((m) => m.id === "photo-removed")?.deleted_at).toBe(
      removedEarlier,
    );
    expect(media.find((m) => m.id === "photo-kept")?.deleted_at).toBe(
      "2026-12-01T10:00:00.000Z",
    );

    const restored = await restoreNodeAction({ nodeId: "node-1" });
    expect(restored.ok).toBe(true);

    expect(store.tables.nodes[0].deleted_at).toBeNull();
    expect(media.find((m) => m.id === "photo-kept")?.deleted_at).toBeNull();
    expect(media.find((m) => m.id === "photo-removed")?.deleted_at).toBe(
      removedEarlier,
    );
  });
});
