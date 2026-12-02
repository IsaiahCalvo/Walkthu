import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "./route";

// Cases from Grok's review of #553: old events against what Stripe holds
// now, customers split across Pro and company plans, and Stripe failing.

const signingSecret = "whsec_web_crypto_test";

type FakeSub = {
  id: string;
  object: "subscription";
  status: string;
  created: number;
  customer: string;
  metadata: Record<string, string>;
  items: { data: Array<{ quantity: number }> };
};

const state = vi.hoisted(() => ({
  meta: {} as Record<string, unknown>,
  writes: 0,
  subs: [] as FakeSub[],
  customers: ["cus_1"] as string[],
  fail: null as null | "list" | "retrieve",
  orgUpdates: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    webhooks: {
      constructEventAsync: (body: string, signature: string, secret: string) =>
        Stripe.webhooks.constructEventAsync(body, signature, secret, undefined, Stripe.createSubtleCryptoProvider()),
    },
    customers: { list: async () => ({ data: state.customers.map((id) => ({ id })), has_more: false }) },
    subscriptions: {
      list: async ({ customer }: { customer: string }) => {
        if (state.fail === "list") throw new Error("Stripe is down");
        return { data: state.subs.filter((sub) => sub.customer === customer), has_more: false };
      },
      retrieve: async (id: string) => {
        if (state.fail === "retrieve") throw new Error("Stripe is down");
        return state.subs.find((sub) => sub.id === id);
      },
    },
  }),
  getStripeWebhookSecret: () => signingSecret,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          state.orgUpdates.push(values);
          return { error: null };
        },
      }),
    }),
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "a@example.com", app_metadata: state.meta } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          state.meta = attrs.app_metadata;
          state.writes += 1;
          return { error: null };
        },
      },
    },
  }),
}));

function sub(id: string, status: string, created: number, plan: Record<string, string>, customer = "cus_1"): FakeSub {
  return {
    id,
    object: "subscription",
    status,
    created,
    customer,
    metadata: { supabase_user_id: "user-1", ...plan },
    items: { data: [{ quantity: 3 }] },
  };
}

const proPlan = (billing: string) => ({ account_plan: "pro", billing_plan_id: billing });
const companyPlan = { organization_id: "org-1", account_plan: "enterprise", billing_plan_id: "enterprise" };

async function deliver(type: string, copy: FakeSub) {
  const body = JSON.stringify({ object: "event", type, data: { object: copy } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: signingSecret });
  return POST(new Request("https://walkthru.tools/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": signature }, body }));
}

const onPro150 = { account_plan: "pro", billing_plan_id: "pro_150", stripe_subscription_id: "sub_new", stripe_customer_id: "cus_1" };

beforeEach(() => {
  state.meta = {};
  state.writes = 0;
  state.subs = [];
  state.customers = ["cus_1"];
  state.fail = null;
  state.orgUpdates = [];
});

it("an older subscription's past_due update while a newer one pays changes nothing", async () => {
  state.meta = { ...onPro150 };
  const old = sub("sub_old", "past_due", 100, proPlan("pro_50"));
  state.subs = [old, sub("sub_new", "active", 200, proPlan("pro_150"))];
  await deliver("customer.subscription.updated", old);
  expect(state.writes).toBe(0);
  expect(state.meta).toMatchObject(onPro150);
});

it("an older subscription's active update changes nothing", async () => {
  state.meta = { ...onPro150 };
  const old = sub("sub_old", "active", 100, proPlan("pro_50"));
  state.subs = [old, sub("sub_new", "active", 200, proPlan("pro_150"))];
  await deliver("customer.subscription.updated", old);
  expect(state.writes).toBe(0);
  expect(state.meta).toMatchObject(onPro150);
});

it("an old subscription updated, then cancelled for real, never moves the account off the newer plan", async () => {
  state.meta = { ...onPro150 };
  const newer = sub("sub_new", "active", 200, proPlan("pro_150"));
  const old = sub("sub_old", "active", 100, proPlan("pro_50"));
  state.subs = [old, newer];
  await deliver("customer.subscription.updated", old);
  expect(state.meta).toMatchObject(onPro150);

  const cancelled = { ...old, status: "canceled" };
  state.subs = [cancelled, newer];
  await deliver("customer.subscription.deleted", cancelled);
  expect(state.meta).toMatchObject(onPro150);
  expect(state.writes).toBe(0);
});

it("a Pro plan and a company plan on different customers: company while it pays, Pro after it ends", async () => {
  state.customers = ["cus_pro", "cus_org"];
  const pro = sub("sub_pro", "active", 100, proPlan("pro_100"), "cus_pro");
  const org = sub("sub_org", "active", 200, companyPlan, "cus_org");
  state.subs = [pro, org];
  await deliver("customer.subscription.created", org);
  expect(state.meta).toMatchObject({ account_plan: "enterprise", stripe_subscription_id: "sub_org" });

  const ended = { ...org, status: "canceled" };
  state.subs = [pro, ended];
  await deliver("customer.subscription.deleted", ended);
  expect(state.meta).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_pro" });
});

it("answers 500 and writes nothing when Stripe's list fails, so Stripe sends the event again", async () => {
  state.meta = { ...onPro150 };
  const copy = sub("sub_new", "canceled", 200, proPlan("pro_150"));
  state.fail = "list";
  const response = await deliver("customer.subscription.deleted", copy);
  expect(response.status).toBe(500);
  expect(state.writes).toBe(0);
  expect(state.meta).toMatchObject(onPro150);
});

it("answers 500 and leaves the company row when fetching a company subscription fails", async () => {
  // A company event with no user on it falls back to fetching the subscription.
  const copy = { ...sub("sub_org", "canceled", 200, companyPlan), metadata: { ...companyPlan } };
  state.fail = "retrieve";
  const response = await deliver("customer.subscription.deleted", copy);
  expect(response.status).toBe(500);
  expect(state.orgUpdates).toEqual([]);
});
