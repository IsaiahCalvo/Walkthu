import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ownersCategory: vi.fn(), rpc: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "guest" }) }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "w1" }),
}));
vi.mock("@/lib/active-recording", () => ({ findActiveWalkthroughRecording: async () => null }));
vi.mock("@/lib/walkthrough-read-model/owner-categories", () => ({ isWalkOwnersCategory: mocks.ownersCategory }));
// The database hides the owner's own Category from a guest: no row.
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      let changed: unknown = null;
      const query = {
        select: () => query, eq: () => query, is: () => query, order: () => query, limit: () => query,
        update: (fields: Record<string, unknown>) => { changed = mocks.update(fields); return query; },
        maybeSingle: async () => ({ data: changed ?? (table === "floors" ? { id: "f1", walkthrough_id: "w1" } : null), error: null }),
      };
      return query;
    },
  }),
}));

import { createNodeAction } from "./node-actions";

const input = { walkthroughId: "w1", floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5, clientId: "aaaa1111", nodeTypeId: "camera" };

// As walkthru.create_node_with_auto_name: a Category that is not the placer's is refused.
beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation(async (_name: string, args: { p_node_type_id: string | null }) =>
    args.p_node_type_id
      ? { data: null, error: { code: "P0001", message: "Node type not found" } }
      : { data: [{ id: "n1", walkthrough_id: "w1", title: "Node 1", node_type_id: null, updated_at: "t1" }], error: null },
  );
  mocks.update.mockReset().mockImplementation((fields: Record<string, unknown>) => ({ ...fields, updated_at: "t2" }));
});

it("lets an edit guest place a Node with a Category of the walk's owner (KAL-1005)", async () => {
  mocks.ownersCategory.mockResolvedValue(true);
  expect(await createNodeAction(input)).toMatchObject({ ok: true, node: { id: "n1", nodeTypeId: "camera", updatedAt: "t2" } });
  expect(mocks.ownersCategory).toHaveBeenCalledWith("w1", "camera");
  expect(mocks.update).toHaveBeenCalledWith({ node_type_id: "camera" });
  const clientIds = mocks.rpc.mock.calls.map(([, args]) => args.p_client_id);
  expect(clientIds).toEqual(["aaaa1111", "aaaa1111"]);
});

it("keeps the Node when the Category is refused after all", async () => {
  mocks.ownersCategory.mockResolvedValue(true);
  mocks.update.mockReturnValue(null);
  expect(await createNodeAction(input)).toMatchObject({ ok: true, node: { id: "n1", nodeTypeId: null } });
});

it("still refuses a Category that is not the walk's", async () => {
  mocks.ownersCategory.mockResolvedValue(false);
  expect(await createNodeAction(input)).toEqual({ ok: false, reason: "Category not found." });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
