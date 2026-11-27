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
