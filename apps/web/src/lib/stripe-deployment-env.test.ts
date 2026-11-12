import { describe, expect, it } from "vitest";
import { validateStripeDeploymentEnv } from "./stripe-deployment-env";

describe("Stripe deployment env validation", () => {
  const liveProductionEnv = {
    VERCEL_ENV: "production",
    STRIPE_SECRET_KEY: "sk_live_walkthrough",
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_live_walkthrough",
    STRIPE_PRO_50_PRICE_ID: "price_pro50",
    STRIPE_PRO_75_PRICE_ID: "price_pro75",
    STRIPE_PRO_100_PRICE_ID: "price_pro100",
    STRIPE_PRO_150_PRICE_ID: "price_pro150",
    STRIPE_ENTERPRISE_PRICE_ID: "price_enterprise",
    STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID: "price_enterprise_usage",
    STRIPE_WEBHOOK_SECRET: "whsec_walkthrough",
  };

  it("rejects Stripe test keys in Vercel production", () => {
    expect(() =>
      validateStripeDeploymentEnv({
        ...liveProductionEnv,
        STRIPE_SECRET_KEY: "sk_test_walkthrough",
      }),
    ).toThrow("STRIPE_SECRET_KEY must be a live Stripe server key");

    expect(() =>
      validateStripeDeploymentEnv({
        ...liveProductionEnv,
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_walkthrough",
      }),
    ).toThrow(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY must be a live Stripe publishable key",
    );
  });

  it("requires every billing price used by checkout in Vercel production", () => {
    expect(() =>
      validateStripeDeploymentEnv({
        ...liveProductionEnv,
        STRIPE_PRO_75_PRICE_ID: undefined,
      }),
    ).toThrow(
      "Missing production Stripe billing env: STRIPE_PRO_75_PRICE_ID.",
    );
  });

  it("allows Stripe test keys outside Vercel production", () => {
    expect(() =>
      validateStripeDeploymentEnv({
        VERCEL_ENV: "preview",
        STRIPE_SECRET_KEY: "sk_test_walkthrough",
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_walkthrough",
      }),
    ).not.toThrow();
  });

  it("skips the live Stripe check on the nightly copy", () => {
    expect(() =>
      validateStripeDeploymentEnv({
        VERCEL_ENV: "production",
        NEXT_PUBLIC_RELEASE_CHANNEL: "nightly",
      }),
    ).not.toThrow();
  });
});
