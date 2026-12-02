import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Suite sync against a fake Supabase that merges app_metadata key by key, as
// Supabase does (a null removes the key), and a fake Stripe whose answers
// change call by call. Each case checks the plan finally stored (Grok's
// review of #555, items 3 and 4).

type Sub = { id: string; status: string; created: number; customer: string; metadata: Record<string, string>; items: { data: never[] } };

const state = vi.hoisted(() => ({
  meta: {} as Record<string, unknown>,
  apps: [] as string[],
  /** What Stripe holds on each subscription list call, in order; the last repeats. */
  stripeTimeline: [] as Array<Sub[] | "down">,
  lists: 0,
  /** Runs once, during the given list call: a webhook saving in the gap. */
  duringList: null as null | { at: number; run: () => void },
}));

function merge(update: Record<string, unknown>) {
  const next = { ...state.meta };
  for (const [key, value] of Object.entries(update)) {
    if (value === null || value === undefined) delete next[key];
    else next[key] = value;
  }
  state.meta = next;
}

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
        const call = state.lists;
        state.lists += 1;
        if (state.duringList?.at === call) state.duringList.run();
        const now = state.stripeTimeline[Math.min(call, state.stripeTimeline.length - 1)] ?? [];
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
          data: { user: { id, email: "a@example.com", email_confirmed_at: "2026-12-01T00:00:00Z", app_metadata: { ...state.meta } } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          merge(attrs.app_metadata);
          return { error: null };
        },
      },
    },
  }),
}));

import { POST } from "./route";

const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite", stripe_customer_id: "cus_1" };
const paidPro100: Sub = {
  id: "sub_walkthru",
  status: "active",
  created: 100,
  customer: "cus_1",
  metadata: { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" },
  items: { data: [] },
};
/** What the webhook saves for paidPro100. */
const webhookSave = { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru", plan_source: null };

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake");
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.meta = { ...suiteGrant };
  state.apps = [];
  state.stripeTimeline = [];
  state.lists = 0;
  state.duringList = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("a webhook save in the gap and a doubtful check after: the account keeps a paid plan, not Free", async () => {
  // The webhook saves Pro 100 while the check before the revoke runs; the
  // revoke then writes Free over its plan keys, but its subscription id stays.
  state.stripeTimeline = [[], "down"];
  state.duringList = { at: 0, run: () => merge(webhookSave) };
  const response = await POST();
  expect(response.status).toBe(200);
  expect(state.meta.account_plan).toBe("pro");
  expect(state.meta).toMatchObject({ stripe_subscription_id: "sub_walkthru" });
  // Not marked as a suite grant, so the suite never takes it back, and the
  // next webhook sets the exact plan from Stripe.
  expect(state.meta.plan_source).toBeUndefined();
});

it("a webhook save in the gap and a sure check after: the paid plan from Stripe is stored", async () => {
  state.stripeTimeline = [[], [paidPro100]];
  state.duringList = { at: 0, run: () => merge(webhookSave) };
  await POST();
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
  expect(state.meta.plan_source).toBeUndefined();
});

it("Stripe says paid but the repair fails: the plan level stays, not as a Kal Voe grant, and the answer says try again", async () => {
  // No plan before the revoke; paid by the check after; then Stripe fails
  // while the repair lists the subscriptions.
  state.stripeTimeline = [[], [paidPro100], "down"];
  const response = await POST();
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ ok: false, changed: false });
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_50" });
  expect(state.meta.plan_source).toBeUndefined();
});

it("a doubtful check with nothing written meanwhile puts the Kal Voe grant back as it was", async () => {
  state.stripeTimeline = [[], "down"];
  await POST();
  expect(state.meta).toMatchObject(suiteGrant);
});

it("old case, now checking what is stored: a plan bought between the read and the save ends up stored", async () => {
  state.stripeTimeline = [[], [paidPro100]];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: true, plan: "walkthru" });
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
  expect(state.meta.plan_source).toBeUndefined();
});

it("old case, now checking what is stored: two syncs at once end with the paid plan stored", async () => {
  state.stripeTimeline = [[], [], [paidPro100]];
  await Promise.all([POST(), POST()]);
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
  expect(state.meta.plan_source).toBeUndefined();
});

it("a clean revoke with merging keeps the account's other keys", async () => {
  state.meta = { ...suiteGrant, role: "member" };
  state.stripeTimeline = [[]];
  await POST();
  expect(state.meta).toMatchObject({ account_plan: "free", billing_plan_id: "free", role: "member", stripe_customer_id: "cus_1" });
  expect(state.meta.plan_source).toBeUndefined();
});
