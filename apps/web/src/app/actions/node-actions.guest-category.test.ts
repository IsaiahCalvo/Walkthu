import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ownersCategory: vi.fn(), rpc: vi.fn() }));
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
      const query = {
        select: () => query, eq: () => query, is: () => query, order: () => query, limit: () => query,
        maybeSingle: async () => ({ data: table === "floors" ? { id: "f1", walkthrough_id: "w1" } : null, error: null }),
      };
      return query;
    },
  }),
}));

import { createNodeAction } from "./node-actions";

const input = { walkthroughId: "w1", floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5, clientId: "aaaa1111", nodeTypeId: "camera" };

beforeEach(() => mocks.rpc.mockReset().mockResolvedValue({ data: [{ id: "n1", walkthrough_id: "w1", title: "Camera 1" }], error: null }));

it("lets an edit guest place a Node with a Category of the walk's owner (KAL-1005)", async () => {
  mocks.ownersCategory.mockResolvedValue(true);
  expect(await createNodeAction(input)).toMatchObject({ ok: true });
  expect(mocks.ownersCategory).toHaveBeenCalledWith("w1", "camera");
});

it("still refuses a Category that is not the walk's", async () => {
  mocks.ownersCategory.mockResolvedValue(false);
  expect(await createNodeAction(input)).toEqual({ ok: false, reason: "Category not found." });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
