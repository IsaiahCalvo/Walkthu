import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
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
import { startSuiteCheckout, suiteKeyConfigured } from "@/lib/kalvoe-suite";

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
  const stripe = getStripe();
  const appUrl = getAppUrl();
  const body = (await request.json().catch(() => ({}))) as {
    plan?: unknown;
    billingPlanId?: unknown;
    companyName?: unknown;
    embedded?: unknown;
    cycle?: unknown;
  };
  const billingPlanId = normalizeCheckoutBillingPlan(body.plan, body.billingPlanId);
  const plan = accountPlanForBillingPlan(billingPlanId);

  // Walkthru Pro on its own is sold through the Kal Voe suite checkout
  // (KAL-856), the same plan and price as kalvoe.com. The plan is tied to this
  // account's email and turned on by /api/billing/suite-sync. Until the suite
  // key is set, the plan could not be turned on here, so the old checkout stays.
  if (billingPlanId === "pro_50" && user.email && suiteKeyConfigured()) {
    try {
      const url = await startSuiteCheckout({
        email: user.email,
        cycle: body.cycle === "yearly" ? "yearly" : "monthly",
        returnUrl: `${appUrl}/?section=settings`,
      });
      return NextResponse.json({ ok: true, url });
    } catch (cause) {
      console.error("Kal Voe checkout failed", cause);
      return NextResponse.json(
        { ok: false, reason: "Could not start checkout. Try again in a minute." },
        { status: 502 },
      );
    }
  }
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
