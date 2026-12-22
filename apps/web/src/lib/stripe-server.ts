import "server-only";

import { randomUUID } from "crypto";
import Stripe from "stripe";
import {
  parseAccountPlan,
  parseBillingPlanId,
  usesDynamicAiUsageBilling,
  type BillingPlanId,
} from "@/lib/account-plan";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { publicAppUrl } from "@/lib/public-app-url";

const STRIPE_API_VERSION = "2026-06-24.dahlia";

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

export function getStripeEnterpriseClaudeUsagePriceId(): string {
  const priceId = process.env.STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID;
  if (!priceId) {
    throw new Error("STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID is not configured.");
  }
  return priceId;
}

export function getStripeEnterpriseAiUsageEventName(): string {
  return (
    process.env.STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME ??
    "walkthrough_enterprise_ai_usage_cents"
  );
}

export async function recordEnterpriseDynamicAiUsage(input: {
  userId: string;
  costCents: number;
  sourceId: string | null;
  sourceTable: string;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: true; billed: boolean } | { ok: false; reason: string }> {
  const costCents = Math.ceil(input.costCents);
  if (!Number.isFinite(costCents) || costCents <= 0) {
    return { ok: false, reason: "AI usage cost must be a positive cent amount." };
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.auth.admin.getUserById(input.userId);
  if (error || !data.user) {
    return { ok: false, reason: error?.message ?? "Supabase user not found." };
  }

  const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const accountPlan = parseAccountPlan(appMeta.account_plan ?? appMeta.accountPlan);
  const billingPlanId = parseBillingPlanId(
    appMeta.billing_plan_id ?? appMeta.billingPlanId,
  );
  const { data: organizationMember, error: organizationErr } = await supabase
    .from("organization_members")
    .select("organization_id, organizations(id, stripe_customer_id, billing_status)")
    .eq("user_id", input.userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (organizationErr) return { ok: false, reason: organizationErr.message };

  const organization = Array.isArray(organizationMember?.organizations)
    ? organizationMember?.organizations[0]
    : organizationMember?.organizations;
  if (!organization && (!usesDynamicAiUsageBilling(accountPlan) || billingPlanId !== "enterprise")) {
    return { ok: true, billed: false };
  }

  const stripeCustomerId = organization?.stripe_customer_id ?? appMeta.stripe_customer_id;
  if (typeof stripeCustomerId !== "string" || !stripeCustomerId) {
    return { ok: false, reason: "Enterprise Stripe customer is not configured." };
  }

  const stripe = getStripe();
  const identifier = randomUUID();
  const meterEvent = await stripe.billing.meterEvents.create({
    event_name: getStripeEnterpriseAiUsageEventName(),
    identifier,
    payload: {
      stripe_customer_id: stripeCustomerId,
      value: String(costCents),
    },
  });

  const organizationId =
    typeof organization?.id === "string" ? organization.id : null;
  const metadata = {
    ...(input.metadata ?? {}),
    stripeCustomerId,
    stripeMeterEventIdentifier: meterEvent.identifier,
    stripeEventName: meterEvent.event_name,
    organizationId,
  };

  const { error: insertError } = await supabase.from("billing_usage_events").insert({
    owner_id: input.userId,
    organization_id: organizationId,
    feature: "enterprise_dynamic_ai_usage",
    quantity: costCents,
    unit: "cents",
    source_id: input.sourceId,
    source_table: input.sourceTable,
    metadata,
  });
  if (insertError) return { ok: false, reason: insertError.message };

  if (organizationId) {
    const { error: orgUsageError } = await supabase
      .from("organization_usage_events")
      .insert({
        organization_id: organizationId,
        created_by: input.userId,
        feature: "enterprise_dynamic_ai_usage",
        quantity: costCents,
        unit: "cents",
        source_id: input.sourceId,
        source_table: input.sourceTable,
        metadata,
      });
    if (orgUsageError) return { ok: false, reason: orgUsageError.message };
  }

  return { ok: true, billed: true };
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
    (publicAppUrl() || undefined) ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.replace(/^/, "https://") ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
