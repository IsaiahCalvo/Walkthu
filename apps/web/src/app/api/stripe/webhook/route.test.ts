import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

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
  appMetadata: {} as Record<string, unknown>,
  written: null as Record<string, unknown> | null,
  writes: 0,
  subs: [] as FakeSub[],
  orgUpdates: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    webhooks: {
      constructEventAsync: (body: string, signature: string, secret: string) =>
        Stripe.webhooks.constructEventAsync(
          body,
          signature,
          secret,
          undefined,
          Stripe.createSubtleCryptoProvider(),
        ),
    },
    customers: { list: async () => ({ data: [{ id: "cus_1" }] }) },
    subscriptions: {
      list: async ({ customer }: { customer: string }) => ({
        data: state.subs.filter((sub) => sub.customer === customer),
      }),
      retrieve: async (id: string) => {
        const sub = state.subs.find((item) => item.id === id);
        if (!sub) throw new Error(`no subscription ${id}`);
        return sub;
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
      upsert: async () => ({ error: null }),
    }),
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "a@example.com", app_metadata: state.appMetadata } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          state.written = attrs.app_metadata;
          state.appMetadata = attrs.app_metadata;
          state.writes += 1;
          return { error: null };
        },
      },
    },
  }),
}));

async function deliver(event: unknown) {
  const body = JSON.stringify(event);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: signingSecret });
  return POST(
    new Request("https://walkthru.tools/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body,
    }),
  );
}

function makeSub(id: string, status: string, metadata: Record<string, string>, created = 100): FakeSub {
  return { id, object: "subscription", status, created, customer: "cus_1", metadata, items: { data: [{ quantity: 3 }] } };
}

/** Stripe now holds `sub`; an event about it arrives (its copy may be old). */
function setSub(sub: FakeSub) {
  state.subs = [...state.subs.filter((item) => item.id !== sub.id), sub];
}

function eventFor(type: string, sub: FakeSub, status = sub.status) {
  return { object: "event", type, data: { object: { ...sub, status } } };
}

const pro100 = { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" };
const enterprise = {
  supabase_user_id: "user-1",
  organization_id: "org-1",
  account_plan: "enterprise",
  billing_plan_id: "enterprise",
};
const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };

beforeEach(() => {
  state.written = null;
  state.writes = 0;
  state.subs = [];
  state.orgUpdates = [];
  state.appMetadata = {};
});

it("accepts a valid signature when Stripe uses async Web Crypto", async () => {
  const response = await deliver({ object: "event", type: "customer.created", data: { object: {} } });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ received: true });
});

it("a plan bought on Walkthru's Stripe clears the suite mark, so ending the suite plan keeps it (#543)", async () => {
  state.appMetadata = { ...suiteGrant };
  const sub = makeSub("sub_walkthru", "active", pro100);
  setSub(sub);
  const response = await deliver(eventFor("customer.subscription.updated", sub));
  expect(response.status).toBe(200);
  expect(state.written).toMatchObject({
    account_plan: "pro",
    billing_plan_id: "pro_100",
    stripe_subscription_id: "sub_walkthru",
    plan_source: null,
  });
});

describe("subscription states (#545)", () => {
  beforeEach(() => {
    state.appMetadata = { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru", stripe_customer_id: "cus_1" };
  });

  it("keeps the paid plan while Stripe retries a late payment", async () => {
    const sub = makeSub("sub_walkthru", "past_due", pro100);
    setSub(sub);
    await deliver(eventFor("customer.subscription.updated", sub));
    expect(state.appMetadata).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
  });

  it("a paused subscription goes to Free but keeps its id, so it can come back", async () => {
    const sub = makeSub("sub_walkthru", "paused", pro100);
    setSub(sub);
    await deliver(eventFor("customer.subscription.paused", sub));
    expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: "sub_walkthru" });
  });

  it("an unpaid subscription, on its own, goes to Free but keeps its id", async () => {
    const sub = makeSub("sub_walkthru", "unpaid", pro100);
    setSub(sub);
    await deliver(eventFor("customer.subscription.updated", sub));
    expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: "sub_walkthru" });
  });

  it("a cancelled subscription goes to Free", async () => {
    const sub = makeSub("sub_walkthru", "canceled", pro100);
    setSub(sub);
    await deliver(eventFor("customer.subscription.deleted", sub));
    expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: null });
  });

  it("an old subscription ending does not take away the one the account pays for now", async () => {
    setSub(makeSub("sub_walkthru", "active", pro100, 200));
    const old = makeSub("sub_old", "canceled", pro100, 100);
    setSub(old);
    await deliver(eventFor("customer.subscription.deleted", old));
    expect(state.written).toBeNull();
  });

  it("an update from an older paid subscription can't overwrite the newer plan", async () => {
    state.appMetadata = { account_plan: "pro", billing_plan_id: "pro_150", stripe_subscription_id: "sub_new", stripe_customer_id: "cus_1" };
    setSub(makeSub("sub_new", "active", { ...pro100, billing_plan_id: "pro_150" }, 200));
    const old = makeSub("sub_old", "trialing", { ...pro100, billing_plan_id: "pro_50" }, 100);
    setSub(old);
    await deliver(eventFor("customer.subscription.updated", old));
    expect(state.written).toBeNull();
    expect(state.appMetadata).toMatchObject({ billing_plan_id: "pro_150", stripe_subscription_id: "sub_new" });
  });

  it("an old update then the old one's cancel never drop the account to Free", async () => {
    state.appMetadata = { account_plan: "pro", billing_plan_id: "pro_150", stripe_subscription_id: "sub_new" };
    setSub(makeSub("sub_new", "active", { ...pro100, billing_plan_id: "pro_150" }, 200));
    const old = makeSub("sub_old", "canceled", { ...pro100, billing_plan_id: "pro_50" }, 100);
    setSub(old);
    await deliver(eventFor("customer.subscription.updated", old, "active"));
    await deliver(eventFor("customer.subscription.deleted", old));
    expect(state.appMetadata).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_150", stripe_subscription_id: "sub_new" });
  });

  it("does nothing while the first payment is still going through", async () => {
    const sub = makeSub("sub_walkthru", "incomplete", pro100);
    state.subs = [sub];
    await deliver(eventFor("customer.subscription.created", sub));
    expect(state.written).toBeNull();
  });
});

describe("with no Walkthru subscription id stored (Kal Voe suite plan)", () => {
  it("an old subscription's cancel, unpaid or pause leaves the suite plan alone", async () => {
    for (const status of ["canceled", "unpaid", "paused"]) {
      state.appMetadata = { ...suiteGrant };
      state.written = null;
      const old = makeSub("sub_old", status, pro100);
      state.subs = [old];
      await deliver(eventFor("customer.subscription.updated", old));
      expect(state.written).toBeNull();
    }
  });
});

describe("company (Enterprise) subscriptions", () => {
  it("move the owner off a Kal Voe grant, even with no checkout event", async () => {
    state.appMetadata = { ...suiteGrant };
    const org = makeSub("sub_org", "active", enterprise);
    setSub(org);
    await deliver(eventFor("customer.subscription.updated", org));
    expect(state.written).toMatchObject({ account_plan: "enterprise", billing_plan_id: "enterprise", plan_source: null });
  });

  it("Pro, then a company plan, then the company plan ends: the owner is back on the Pro they still pay for", async () => {
    const pro = makeSub("sub_pro", "active", pro100, 100);
    setSub(pro);
    await deliver(eventFor("customer.subscription.created", pro));
    expect(state.appMetadata).toMatchObject({ account_plan: "pro", stripe_subscription_id: "sub_pro" });

    const org = makeSub("sub_org", "active", enterprise, 200);
    setSub(org);
    await deliver(eventFor("customer.subscription.created", org));
    expect(state.appMetadata).toMatchObject({ account_plan: "enterprise", stripe_subscription_id: "sub_org" });

    setSub({ ...org, status: "canceled" });
    await deliver(eventFor("customer.subscription.deleted", { ...org, status: "canceled" }));
    expect(state.appMetadata).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_pro" });
  });

  it("when the company plan ends with nothing else paid, the owner goes to Free", async () => {
    state.appMetadata = { account_plan: "enterprise", billing_plan_id: "enterprise", stripe_subscription_id: "sub_org" };
    const org = makeSub("sub_org", "canceled", enterprise);
    setSub(org);
    await deliver(eventFor("customer.subscription.deleted", org));
    expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: null });
    expect(state.orgUpdates.at(-1)).toMatchObject({ billing_status: "cancelled", stripe_subscription_id: null });
  });

  it("a late 'incomplete' created event can't undo a finished company checkout", async () => {
    state.appMetadata = { account_plan: "enterprise", billing_plan_id: "enterprise", stripe_subscription_id: "sub_org" };
    // Stripe now holds the subscription active; the created event's copy is old.
    const org = makeSub("sub_org", "active", enterprise);
    setSub(org);
    await deliver(eventFor("customer.subscription.created", org, "incomplete"));
    expect(state.orgUpdates.at(-1)).toMatchObject({ billing_status: "active", stripe_subscription_id: "sub_org" });
    expect(state.appMetadata).toMatchObject({ account_plan: "enterprise" });
  });

  it("an 'incomplete' company subscription leaves the company row alone", async () => {
    const org = makeSub("sub_org", "incomplete", enterprise);
    setSub(org);
    await deliver(eventFor("customer.subscription.created", org));
    expect(state.orgUpdates).toEqual([]);
  });

  it("the company row keeps its subscription id on a late payment", async () => {
    const org = makeSub("sub_org", "past_due", enterprise);
    setSub(org);
    await deliver(eventFor("customer.subscription.updated", org));
    expect(state.orgUpdates.at(-1)).toMatchObject({ billing_status: "past_due", stripe_subscription_id: "sub_org" });
  });
});

it("a finished checkout sets the plan from the subscription Stripe holds", async () => {
  state.appMetadata = { ...suiteGrant };
  setSub(makeSub("sub_walkthru", "active", pro100));
  await deliver({
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        object: "checkout.session",
        client_reference_id: "user-1",
        customer: "cus_1",
        subscription: "sub_walkthru",
        metadata: pro100,
      },
    },
  });
  expect(state.written).toMatchObject({
    account_plan: "pro",
    billing_plan_id: "pro_100",
    stripe_subscription_id: "sub_walkthru",
    plan_source: null,
  });
});

describe("subscription states (#545)", () => {
  beforeEach(() => {
    adminState.written = null;
    adminState.appMetadata = {
      account_plan: "pro",
      billing_plan_id: "pro_100",
      stripe_subscription_id: "sub_walkthru",
    };
  });

  it("keeps the paid plan while Stripe retries a late payment", async () => {
    await deliver(subscriptionEvent("customer.subscription.updated", "past_due", pro100));
    expect(adminState.written).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_walkthru" });
  });

  it("an unpaid or paused subscription goes to Free but keeps its id, so it can come back", async () => {
    await deliver(subscriptionEvent("customer.subscription.paused", "paused", pro100));
    expect(adminState.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: "sub_walkthru" });
    await deliver(subscriptionEvent("customer.subscription.updated", "unpaid", pro100));
    expect(adminState.written).toMatchObject({ account_plan: "free", stripe_subscription_id: "sub_walkthru" });
  });

  it("a cancelled subscription goes to Free", async () => {
    await deliver(subscriptionEvent("customer.subscription.deleted", "canceled", pro100));
    expect(adminState.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: null });
  });

  it("an old subscription ending does not take away the one the account pays for now", async () => {
    await deliver(subscriptionEvent("customer.subscription.deleted", "canceled", pro100, "sub_old"));
    expect(adminState.written).toBeNull();
  });

  it("does nothing while the first payment is still going through", async () => {
    await deliver(subscriptionEvent("customer.subscription.created", "incomplete", pro100));
    expect(adminState.written).toBeNull();
  });

  it("a company subscription moves its owner off a Kal Voe grant, even with no checkout event", async () => {
    adminState.appMetadata = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };
    const enterprise = { supabase_user_id: "user-1", organization_id: "org-1", account_plan: "enterprise", billing_plan_id: "enterprise" };
    await deliver(subscriptionEvent("customer.subscription.updated", "active", enterprise, "sub_org"));
    expect(adminState.written).toMatchObject({ account_plan: "enterprise", billing_plan_id: "enterprise", plan_source: null });
  });

  it("when the company subscription ends, only an Enterprise owner plan is taken back", async () => {
    const enterprise = { supabase_user_id: "user-1", organization_id: "org-1", account_plan: "enterprise", billing_plan_id: "enterprise" };
    await deliver(subscriptionEvent("customer.subscription.deleted", "canceled", enterprise, "sub_org"));
    expect(adminState.written).toBeNull();
    adminState.appMetadata = { account_plan: "enterprise", billing_plan_id: "enterprise", stripe_subscription_id: "sub_org" };
    await deliver(subscriptionEvent("customer.subscription.deleted", "canceled", enterprise, "sub_org"));
    expect(adminState.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", stripe_subscription_id: null });
  });
});
