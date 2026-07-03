import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  clientIpFromHeaders,
  limit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { buildEnterpriseCheckoutMetadata } from "@/lib/enterprise-billing";
import { createPendingEnterpriseOrganization } from "@/lib/organizations";
import {
  getAppUrl,
  getStripe,
  getStripeEnterpriseClaudeUsagePriceId,
  getStripeEnterprisePriceId,
  getStripePriceIdForBillingPlan,
} from "@/lib/stripe-server";
import {
  maxCloudTranscriptionSecondsForBillingPlan,
  parseBillingPlanId,
  PLAN_CONFIGS,
  proCloudTierFor,
  type BillingPlanId,
} from "@/lib/account-plan";
import { createClient } from "@/utils/supabase/server";

type CheckoutPlan = "pro" | "enterprise";

function accountPlanForBillingPlan(planId: BillingPlanId): CheckoutPlan {
  return planId === "enterprise" ? "enterprise" : "pro";
}

function normalizeCheckoutBillingPlan(plan: unknown, billingPlanId: unknown): BillingPlanId {
  if (plan === "enterprise" || billingPlanId === "enterprise") return "enterprise";
  const parsed = parseBillingPlanId(billingPlanId);
  return parsed.startsWith("pro_") ? parsed : "pro_50";
}

function includedCloudMinutes(planId: BillingPlanId): string {
  if (planId === "enterprise") return "unlimited";
  const tier = proCloudTierFor(planId);
  return String(tier.cloudHours * 60);
}

function maxTranscriptionMinutes(planId: BillingPlanId): string {
  const seconds = maxCloudTranscriptionSecondsForBillingPlan(planId);
  return seconds === null ? "unlimited" : String(Math.round(seconds / 60));
}

export async function POST(request: Request) {
  const user = await requireUser();

  // Per-user cap (primary) plus a per-IP guard so one session can't loop
  // checkout to spawn unbounded pending orgs + Stripe sessions.
  const [userGate, ipGate] = await Promise.all([
    limit("billing-checkout", user.id, "user"),
    limit("billing-checkout", clientIpFromHeaders(request.headers), "ip"),
  ]);
  const gate = !userGate.allowed ? userGate : !ipGate.allowed ? ipGate : null;
  if (gate) {
    return NextResponse.json(
      { ok: false, reason: "Too many checkout attempts. Please try again shortly." },
      { status: 429, headers: rateLimitHeaders(gate) },
    );
  }

  const stripe = getStripe();
  const appUrl = getAppUrl();
  const body = (await request.json().catch(() => ({}))) as {
    plan?: unknown;
    billingPlanId?: unknown;
    companyName?: unknown;
    embedded?: unknown;
  };
  const billingPlanId = normalizeCheckoutBillingPlan(body.plan, body.billingPlanId);
  const plan = accountPlanForBillingPlan(billingPlanId);
  const quantity = PLAN_CONFIGS[plan].minimumSeats ?? 1;
  const embedded = body.embedded === true;
  let organizationId: string | null = null;
  if (billingPlanId === "enterprise") {
    const companyName =
      typeof body.companyName === "string" ? body.companyName.trim() : "";
    const supabase = await createClient();
    const organization = await createPendingEnterpriseOrganization({
      supabase,
      userId: user.id,
      companyName,
    });
    if (!organization.ok) {
      return NextResponse.json(organization, { status: 400 });
    }
    organizationId = organization.organizationId;
  }
  const metadata =
    billingPlanId === "enterprise" && organizationId
      ? buildEnterpriseCheckoutMetadata({
          userId: user.id,
          organizationId,
          minimumSeats: quantity,
        })
      : {
          supabase_user_id: user.id,
          account_plan: plan,
          billing_plan_id: billingPlanId,
          minimum_seats: String(quantity),
          cloud_transcription_minutes: includedCloudMinutes(billingPlanId),
          max_transcription_minutes: maxTranscriptionMinutes(billingPlanId),
        };

  const lineItems =
    plan === "enterprise"
      ? [
          {
            price: getStripeEnterprisePriceId(),
            quantity,
            adjustable_quantity: {
              enabled: true,
              minimum: PLAN_CONFIGS.enterprise.minimumSeats ?? 3,
              maximum: 999,
            },
          },
          {
            price: getStripeEnterpriseClaudeUsagePriceId(),
          },
        ]
      : [
          {
            price: getStripePriceIdForBillingPlan(billingPlanId),
            quantity,
          },
        ];

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(embedded ? { ui_mode: "embedded_page" as const } : {}),
    customer_email: user.email ?? undefined,
    client_reference_id: user.id,
    line_items: lineItems,
    ...(embedded
      ? { return_url: `${appUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}` }
      : {
          success_url: `${appUrl}/?billing=success`,
          cancel_url: `${appUrl}/?billing=cancelled`,
        }),
    subscription_data: {
      metadata,
    },
    metadata,
  });

  if (embedded) {
    if (!session.client_secret) {
      return NextResponse.json(
        { ok: false, reason: "Could not create embedded checkout session." },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      clientSecret: session.client_secret,
    });
  }

  if (!session.url) {
    return NextResponse.json(
      { ok: false, reason: "Could not create checkout session." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, url: session.url });
}
