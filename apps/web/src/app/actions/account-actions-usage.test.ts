import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/account-deletion", () => ({ deleteSuiteAccount: vi.fn() }));

import { getAccountUsageAction } from "./account-actions";

let filters: Record<string, Array<[string, unknown]>>;
let counts: Record<string, { count: number | null; error: { message: string } | null }>;
let storage: { data: unknown; error: { message: string } | null };

beforeEach(() => {
  filters = {};
  counts = { walkthroughs: { count: 1, error: null }, templates: { count: 1, error: null } };
  storage = { data: "1048576", error: null };
  mocks.requireUser.mockResolvedValue({ id: "user-1", accountPlan: "free" });
  mocks.createClient.mockResolvedValue({
    from: (table: string) => {
      const seen: Array<[string, unknown]> = (filters[table] = []);
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (seen.push([column, value]), query),
        is: (column: string, value: unknown) => (seen.push([column, value]), query),
        then: (resolve: (value: unknown) => void) => resolve(counts[table]),
      };
      return query;
    },
    rpc: async () => storage,
  });
});

describe("getAccountUsageAction", () => {
  it("counts what the plan's own checks count, against the same limits", async () => {
    expect(await getAccountUsageAction()).toEqual({
      plan: "free",
      documents: { used: 1, limit: 2 },
      templates: { used: 1, limit: 1 },
      storageBytes: { used: 1048576, limit: 2 * 1024 ** 3 },
    });
    expect(filters.walkthroughs).toEqual([["owner_id", "user-1"], ["deleted_at", null], ["archived_at", null]]);
    expect(filters.templates).toEqual([["owner_id", "user-1"], ["deleted_at", null]]);
  });

  it("has no limit where the plan has none", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user-1", accountPlan: "developer" });
    const usage = await getAccountUsageAction();
    expect([usage?.documents.limit, usage?.templates.limit, usage?.storageBytes.limit]).toEqual([null, null, null]);
    mocks.requireUser.mockResolvedValue({ id: "user-1", accountPlan: "pro", billingPlanId: "pro_suite" });
    expect((await getAccountUsageAction())?.storageBytes.limit).toBe(100 * 1024 ** 3);
  });

  it("answers nothing, never a wrong number, when a count fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    counts.templates = { count: null, error: { message: "down" } };
    expect(await getAccountUsageAction()).toBeNull();
  });
});
