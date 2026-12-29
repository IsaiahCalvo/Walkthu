import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rows: { data: null as unknown, error: null as unknown },
  role: { data: null as unknown, error: null as unknown },
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserProfile: vi.fn(),
  getCurrentUserResult: async () => ({ user: { id: "g", isGuest: true }, transientError: false }),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => {
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order"]) builder[name] = () => builder;
    builder.limit = async () => db.rows;
    return { from: () => builder, rpc: async () => db.role };
  },
}));

import { handleHomePageDataRequest } from "./page-data";

// KAL-1054: a guest was told "Your guest link has ended" when the database
// did not answer.
describe("a guest's Home", () => {
  beforeEach(() => {
    db.rows = { data: [{ walkthrough_id: "w" }], error: null };
    db.role = { data: "editor", error: null };
  });

  it("opens the walk of a live link", async () => {
    expect(await (await handleHomePageDataRequest()).json()).toEqual({ kind: "guest-redirect", redirectTo: "/walkthroughs/w" });
  });

  it("says the link ended only when the database said so", async () => {
    db.role = { data: null, error: null };
    expect(await (await handleHomePageDataRequest()).json()).toEqual({ kind: "guest-ended" });
  });

  it.each(["rows", "role"] as const)("asks again when the %s could not be read", async (part) => {
    db[part] = { data: null, error: { message: "timeout" } };
    expect((await handleHomePageDataRequest()).status).toBe(503);
  });
});
