import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "user-1" }) }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "w1" }),
}));
vi.mock("@/lib/active-recording", () => ({ findActiveWalkthroughRecording: async () => null }));

import { createNodeAction } from "./node-actions";

type Row = Record<string, unknown> & { client_id: string; deleted_at: string | null };
let saved: Row[] = [];
let rpc = vi.fn();
let updates: Array<Record<string, unknown>> = [];

function node(overrides: Partial<Row> = {}): Row {
  return {
    id: "real-1",
    client_id: "aaaa1111",
    title: "Node 1",
    page_index: 0,
    x_pct: 0.5,
    y_pct: 0.5,
    floor_id: "f1",
    walkthrough_id: "w1",
    node_type_id: null,
    updated_at: "now",
    created_during_recording_id: null,
    deleted_at: null,
    ...overrides,
  };
}

/** Answers `.from("nodes")` from `saved`, applying the filters asked for. */
function client() {
  return {
    rpc,
    from: (table: string) => {
      let rows: Array<Record<string, unknown>> = table === "nodes" ? [...saved]
        : table === "node_types" ? [{ walkthrough_id: "w1" }] : [{ id: "f1", walkthrough_id: "w1" }];
      const query = {
        select: () => query,
        update: (values: Record<string, unknown>) => (updates.push(values), query),
        eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === undefined || row[column] === value)), query),
        is: (column: string, value: unknown) => ((rows = rows.filter((row) => (row[column] ?? null) === value)), query),
        order: () => ((rows = rows.sort((a, b) => Number(Boolean(a.deleted_at)) - Number(Boolean(b.deleted_at)))), query),
        limit: () => query,
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      };
      return query;
    },
  };
}

const input = { walkthroughId: "w1", floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5, clientId: "aaaa1111" };

describe("a Node sent again (#1159)", () => {
  beforeEach(() => {
    saved = [];
    updates = [];
    rpc = vi.fn(async () => ({ data: [node({ id: "real-2" })], error: null }));
    mocks.createClient.mockImplementation(async () => client());
  });

  it("answers with the Node the first send made", async () => {
    saved = [node()];
    expect(await createNodeAction(input)).toMatchObject({ ok: true, node: { id: "real-1" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not bring back a Node deleted since", async () => {
    saved = [node({ deleted_at: "2026-12-22T00:00:00Z" })];
    expect(await createNodeAction(input)).toEqual({ ok: false, reason: "This Node was deleted." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers with the other send's Node when that one saved first", async () => {
    rpc = vi.fn(async () => {
      saved = [node()];
      return { data: null, error: { code: "23505", message: "duplicate key" } } as never;
    });
    expect(await createNodeAction(input)).toMatchObject({ ok: true, node: { id: "real-1" } });
  });

  it("keeps the shared id a job file already gave it", async () => {
    const clientId = "5f0c1a52-7d0e-4c0a-9a3e-0b1c2d3e4f50";
    const asked = { ...input, clientId, nodeTypeId: "camera" };
    await createNodeAction(asked);
    expect(rpc).toHaveBeenLastCalledWith("create_node_with_auto_name", expect.objectContaining({ p_node_type_id: "camera" }));
    expect(updates.some((values) => "suite_device_id" in values)).toBe(false);

    // The database sets the shared id with the Category, so the Category comes with it.
    await createNodeAction({ ...asked, sharedIdIsOut: true });
    expect(rpc).toHaveBeenLastCalledWith("create_node_with_auto_name", expect.objectContaining({ p_node_type_id: null }));
    expect(updates).toContainEqual({ node_type_id: "camera", suite_device_id: clientId });
  });
});
