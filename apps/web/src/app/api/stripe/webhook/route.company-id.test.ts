import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "./route";

// Grok's review of #555, item 6: the company a subscription event updates
// comes from Stripe's fresh copy, not the event's (possibly old) copy.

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
  subs: [] as FakeSub[],
  meta: {} as Record<string, unknown>,
  orgUpdates: [] as Array<{ id: unknown; values: Record<string, unknown> }>,
}));

vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    webhooks: {
      constructEventAsync: (body: string, signature: string, secret: string) =>
        Stripe.webhooks.constructEventAsync(body, signature, secret, undefined, Stripe.createSubtleCryptoProvider()),
    },
    customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
    subscriptions: {
      list: async () => ({ data: state.subs, has_more: false }),
      retrieve: async (id: string) => state.subs.find((sub) => sub.id === id),
    },
  }),
  getStripeWebhookSecret: () => signingSecret,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (_column: string, id: unknown) => {
          state.orgUpdates.push({ id, values });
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
          return { error: null };
        },
      },
    },
  }),
}));

function companySub(organizationId: string, metadata: Record<string, string> = {}): FakeSub {
  return {
    id: "sub_org",
    object: "subscription",
    status: "active",
    created: 200,
    customer: "cus_1",
    metadata: { organization_id: organizationId, account_plan: "enterprise", billing_plan_id: "enterprise", ...metadata },
    items: { data: [{ quantity: 4 }] },
  };
}

async function deliver(copy: FakeSub) {
  const body = JSON.stringify({ object: "event", type: "customer.subscription.updated", data: { object: copy } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: signingSecret });
  return POST(new Request("https://walkthru.tools/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": signature }, body }));
}

beforeEach(() => {
  state.subs = [];
  state.meta = {};
  state.orgUpdates = [];
});

it("a company event with no user: the fetched copy names the company", async () => {
  state.subs = [companySub("org-now")];
  const response = await deliver(companySub("org-old"));
  expect(response.status).toBe(200);
  expect(state.orgUpdates.map((update) => update.id)).toEqual(["org-now"]);
});

it("a company event with a user: the copy from the fresh list names the company", async () => {
  state.subs = [companySub("org-now", { supabase_user_id: "user-1" })];
  await deliver(companySub("org-old", { supabase_user_id: "user-1" }));
  expect(state.orgUpdates.map((update) => update.id)).toEqual(["org-now"]);
  expect(state.orgUpdates[0].values).toMatchObject({ seat_count: 4, stripe_subscription_id: "sub_org" });
});

it("an event whose old copy had no company still updates the company Stripe now shows", async () => {
  const fresh = companySub("org-now", { supabase_user_id: "user-1" });
  state.subs = [fresh];
  const old = { ...fresh, metadata: { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" } };
  await deliver(old);
  expect(state.orgUpdates.map((update) => update.id)).toEqual(["org-now"]);
});
