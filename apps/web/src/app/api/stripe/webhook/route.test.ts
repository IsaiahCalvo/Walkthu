import Stripe from "stripe";
import { expect, it, vi } from "vitest";

import { POST } from "./route";

const signingSecret = "whsec_web_crypto_test";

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

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, app_metadata: adminState.appMetadata } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          adminState.written = attrs.app_metadata;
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
