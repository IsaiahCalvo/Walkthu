import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  reads: [] as Record<string, unknown>[],
  written: null as Record<string, unknown> | null,
  apps: [] as string[],
  standing: [] as Array<"paid" | "none" | "unknown">,
  reconciles: 0,
  writes: 0,
}));

vi.mock("@/lib/walkthru-stripe-sync", () => ({
  walkthruStripeStanding: async () => (state.standing.length > 1 ? state.standing.shift() : state.standing[0]) ?? "none",
  reconcileUserPlan: async () => {
    state.reconciles += 1;
    return { changed: true, patch: {}, subscriptions: [] };
  },
}));

vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "user-1", email: "a@example.com", isGuest: false }),
}));

vi.mock("@/lib/kalvoe-suite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kalvoe-suite")>();
  return {
    ...actual,
    suiteKeyConfigured: () => true,
    fetchSuiteStatus: async () => ({ apps: state.apps, plans: [] }),
  };
});

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: {
              id,
              email: "a@example.com",
              email_confirmed_at: "2026-12-01T00:00:00Z",
              app_metadata: state.reads.length > 1 ? state.reads.shift() : state.reads[0],
            },
          },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          state.written = attrs.app_metadata;
          state.writes += 1;
          return { error: null };
        },
      },
    },
  }),
}));

import { POST } from "./route";

const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };

beforeEach(() => {
  state.written = null;
  state.apps = [];
  state.standing = [];
  state.reconciles = 0;
  state.writes = 0;
});

it("decides from a fresh read, so a Walkthru plan saved during the Kal Voe call is kept (#545)", async () => {
  // First read: the suite grant. Second read, after the Kal Voe call: a
  // webhook has saved Pro 100 bought on Walkthru's own Stripe.
  state.reads = [suiteGrant, { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1", plan_source: null }];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: false });
  expect(state.written).toBeNull();
});

it("still takes back the suite grant when the suite plan has ended", async () => {
  state.reads = [suiteGrant, suiteGrant];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: true, plan: "revoke" });
  expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", plan_source: null });
});

it("before taking a plan back, a paid Walkthru subscription wins: its plan is set from Stripe, no revoke", async () => {
  state.reads = [suiteGrant, suiteGrant];
  state.standing = ["paid"];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, plan: "walkthru" });
  expect(state.written).toBeNull();
  expect(state.reconciles).toBe(1);
});

it("a Walkthru plan saved between the last read and the save is restored from Stripe right after (#545)", async () => {
  state.reads = [suiteGrant, suiteGrant];
  // No paid subscription when checked; one exists by the check after the save.
  state.standing = ["none", "paid"];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: true, plan: "walkthru" });
  expect(state.written).toMatchObject({ account_plan: "free" });
  expect(state.reconciles).toBe(1);
});

it("two syncs at once both end with the Walkthru plan Stripe holds", async () => {
  state.reads = [suiteGrant];
  state.standing = ["none", "none", "paid"];
  const [a, b] = await Promise.all([POST(), POST()]);
  const answers = [await a.json(), await b.json()];
  expect(answers.some((answer) => answer.plan === "walkthru")).toBe(true);
  expect(state.reconciles).toBeGreaterThanOrEqual(1);
});

it("does not take a plan back when Walkthru's Stripe can't be reached", async () => {
  state.reads = [suiteGrant, suiteGrant];
  state.standing = ["unknown"];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: false });
  expect(state.writes).toBe(0);
});
