import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Suite sync with the real Walkthru-Stripe code and a fake Stripe, so each
// case checks what is finally stored on the account, not just that a repair
// was asked for (Grok's review of #553).

type Sub = { id: string; status: string; created: number; customer: string; metadata: Record<string, string>; items: { data: never[] } };

const state = vi.hoisted(() => ({
  meta: {} as Record<string, unknown>,
  apps: [] as string[],
  /** What Stripe holds on each subscription list call, in order; the last repeats. */
  stripeTimeline: [] as Array<Sub[] | "down">,
  lists: 0,
}));

vi.mock("server-only", () => ({}));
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
vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
    subscriptions: {
      list: async () => {
        const at = Math.min(state.lists, state.stripeTimeline.length - 1);
        state.lists += 1;
        const now = state.stripeTimeline[at] ?? [];
        if (now === "down") throw new Error("Stripe is down");
        return { data: now, has_more: false };
      },
    },
  }),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "a@example.com", email_confirmed_at: "2026-12-01T00:00:00Z", app_metadata: state.meta } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          state.meta = attrs.app_metadata;
          return { error: null };
        },
      },
    },
  }),
}));

import { POST } from "./route";

const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };
const paidPro100: Sub = {
  id: "sub_walkthru",
  status: "active",
  created: 100,
  customer: "cus_1",
  metadata: { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" },
  items: { data: [] },
};

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake");
  state.meta = { ...suiteGrant };
  state.apps = [];
  state.stripeTimeline = [];
  state.lists = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("read-to-save gap: a Walkthru plan bought while the sync runs is what ends up stored", async () => {
  // No Walkthru plan when checked before the revoke; one by the check after.
  state.stripeTimeline = [[], [paidPro100]];
  await POST();
  expect(state.meta).toMatchObject({
    account_plan: "pro",
    billing_plan_id: "pro_100",
    stripe_subscription_id: "sub_walkthru",
    plan_source: null,
  });
});

it("two syncs at once still end with the paid Walkthru plan stored", async () => {
  state.stripeTimeline = [[], [], [paidPro100]];
  await Promise.all([POST(), POST()]);
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
});

it("a doubtful check after the revoke puts the Kal Voe plan back instead of leaving Free", async () => {
  state.stripeTimeline = [[], "down"];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: false });
  expect(state.meta).toMatchObject(suiteGrant);
});

it("with no Stripe key, nothing is taken back", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  state.stripeTimeline = [[]];
  await POST();
  expect(state.meta).toMatchObject(suiteGrant);
});

it("with Stripe sure there is no Walkthru plan, the ended Kal Voe plan is taken back", async () => {
  state.stripeTimeline = [[]];
  await POST();
  expect(state.meta).toMatchObject({ account_plan: "free", billing_plan_id: "free", plan_source: null });
});
