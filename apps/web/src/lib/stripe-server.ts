import "server-only";

import Stripe from "stripe";
import type { BillingPlanId } from "@/lib/account-plan";

const STRIPE_API_VERSION = "2026-04-22.dahlia";

export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }
  return new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
  });
}

export function getStripeProPriceId(): string {
  const priceId = process.env.STRIPE_PRO_50_PRICE_ID ?? process.env.STRIPE_PRO_PRICE_ID;
  if (!priceId) {
    throw new Error("STRIPE_PRO_50_PRICE_ID is not configured.");
  }
  return priceId;
}

export function getStripePriceIdForBillingPlan(planId: BillingPlanId): string {
  if (planId === "enterprise") return getStripeEnterprisePriceId();
  if (planId === "pro_50") return getStripeProPriceId();
  const envNameByPlan: Partial<Record<BillingPlanId, string>> = {
    pro_75: "STRIPE_PRO_75_PRICE_ID",
    pro_100: "STRIPE_PRO_100_PRICE_ID",
    pro_150: "STRIPE_PRO_150_PRICE_ID",
  };
  const envName = envNameByPlan[planId];
  const priceId = envName ? process.env[envName] : undefined;
  if (!priceId) {
    throw new Error(`${envName ?? "Stripe price"} is not configured.`);
  }
  return priceId;
}

export function getStripeEnterprisePriceId(): string {
  const priceId = process.env.STRIPE_ENTERPRISE_PRICE_ID;
  if (!priceId) {
    throw new Error("STRIPE_ENTERPRISE_PRICE_ID is not configured.");
  }
  return priceId;
}

export function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured.");
  }
  return secret;
}

export function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.replace(/^/, "https://") ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
