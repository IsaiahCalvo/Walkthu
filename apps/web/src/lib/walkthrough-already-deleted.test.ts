import { describe, expect, it, vi } from "vitest";
import {
  findWalkthroughsAlreadyDeletedBy,
  type AlreadyDeletedClient,
} from "./walkthrough-already-deleted";

vi.mock("server-only", () => ({}));

const me = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

function fakeAdmin(tables: Record<string, unknown[]>) {
  const calls: Array<{ table: string; filters: unknown[][] }> = [];
  const admin: AlreadyDeletedClient = {
    from: (table) => ({
      select: () => {
        const call = { table, filters: [] as unknown[][] };
        calls.push(call);
        const q = {
          in: (...args: unknown[]) => (call.filters.push(["in", ...args]), q),
          eq: (...args: unknown[]) => (call.filters.push(["eq", ...args]), q),
          not: (...args: unknown[]) => (call.filters.push(["not", ...args]), q),
          then: (resolve: (v: unknown) => unknown) =>
            Promise.resolve({ data: tables[table] ?? [], error: null }).then(resolve),
        };
        // A thenable query, as supabase-js builds them.
        return q as never;
      },
    }),
  };
  return { admin, calls };
}

describe("findWalkthroughsAlreadyDeletedBy", () => {
  it("finds a personal walkthrough the person deleted (Muse's case)", async () => {
    const { admin, calls } = fakeAdmin({
      walkthroughs: [{ id: "w-muse", owner_id: me, organization_id: null }],
    });
    const gone = await findWalkthroughsAlreadyDeletedBy({ admin, actorId: me, walkthroughIds: ["w-muse"] });
    expect([...gone]).toEqual(["w-muse"]);
    expect(calls[0].filters).toContainEqual(["not", "deleted_at", "is", null]);
  });

  it("never counts someone else's walkthrough, or a company one for a plain member", async () => {
    const { admin } = fakeAdmin({
      walkthroughs: [
        { id: "w-other", owner_id: other, organization_id: null },
        { id: "w-company", owner_id: me, organization_id: "org-1" },
        { id: "w-admin", owner_id: other, organization_id: "org-2" },
      ],
      organization_members: [
        { organization_id: "org-1", role: "member" },
        { organization_id: "org-2", role: "admin" },
      ],
    });
    const gone = await findWalkthroughsAlreadyDeletedBy({
      admin,
      actorId: me,
      walkthroughIds: ["w-other", "w-company", "w-admin"],
    });
    expect([...gone]).toEqual(["w-admin"]);
  });
});
