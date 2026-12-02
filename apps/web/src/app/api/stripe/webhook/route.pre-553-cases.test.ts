import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const signingSecret = "whsec_web_crypto_test";

// Harness only (test cases below are word for word from before #553). The
// webhook now reads the subscriptions Stripe holds instead of the event's
// copy, so this fake Stripe holds what these cases assume: the account's
// stored subscription, live on its stored plan, plus the subscription the
// delivered event reports, as the event reports it.
const stripeModel = vi.hoisted(() => ({
  event: null as Record<string, unknown> | null,
}));

function modelSubscriptions() {
  const meta = adminState.appMetadata;
  const subs: Record<string, unknown>[] = [];
  const storedId = meta.stripe_subscription_id;
  if (typeof storedId === "string" && (meta.account_plan ?? "free") !== "free") {
    subs.push({
      id: storedId,
      object: "subscription",
      status: "active",
      created: 0,
      customer: null,
      metadata: { supabase_user_id: "user-1", account_plan: meta.account_plan, billing_plan_id: meta.billing_plan_id },
      items: { data: [] },
    });
  }
  const event = stripeModel.event;
  if (event && typeof event.id === "string") {
    const reported: Record<string, unknown> = { created: 1, ...event };
    const at = subs.findIndex((sub) => sub.id === reported.id);
    if (at >= 0) subs[at] = reported;
    else subs.push(reported);
  }
  return subs;
}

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
        ).then((event) => {
          stripeModel.event = (event.data?.object ?? null) as unknown as Record<string, unknown> | null;
          return event;
        }),
    },
    customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
    subscriptions: {
      list: async () => ({ data: modelSubscriptions(), has_more: false }),
      retrieve: async (id: string) => modelSubscriptions().find((sub) => sub.id === id),
    },
  }),
  getStripeWebhookSecret: () => signingSecret,
}));

it("accepts a valid signature when Stripe uses async Web Crypto", async () => {
  const body = JSON.stringify({
    object: "event",
    type: "customer.created",
    data: { object: {} },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: body,
    secret: signingSecret,
  });
  const response = await POST(
    new Request("https://walkthru.tools/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body,
    }),
  );

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ received: true });
});

const adminState = vi.hoisted(() => ({
  appMetadata: {} as Record<string, unknown>,
  written: null as Record<string, unknown> | null,
}));

function subscriptionEvent(
  type: string,
  status: string,
  metadata: Record<string, string>,
  id = "sub_walkthru",
) {
  return {
    object: "event",
    type,
    data: { object: { id, object: "subscription", status, customer: "cus_1", metadata, items: { data: [{ quantity: 3 }] } } },
  };
}

const pro100 = { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" };

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, app_metadata: adminState.appMetadata } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          adminState.written = attrs.app_metadata;
          // Harness: the account keeps what was saved, as Supabase does.
          adminState.appMetadata = attrs.app_metadata;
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

it("a plan bought on Walkthru's Stripe clears the suite mark, so ending the suite plan keeps it (#543)", async () => {
  adminState.appMetadata = {
    account_plan: "pro",
    billing_plan_id: "pro_50",
    plan_source: "kalvoe_suite",
  };
  adminState.written = null;
  const response = await deliver({
    object: "event",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_walkthru",
        object: "subscription",
        status: "active",
        customer: "cus_1",
        metadata: { supabase_user_id: "user-1", account_plan: "pro", billing_plan_id: "pro_100" },
      },
    },
  });
  expect(response.status).toBe(200);
  expect(adminState.written).toMatchObject({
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
