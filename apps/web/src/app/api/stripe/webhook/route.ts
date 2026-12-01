import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
  parseAccountPlan,
  parseBillingPlanId,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";
import {
  enterpriseSeatQuantityFromSubscription,
  stripeStatusToOrganizationBillingStatus,
} from "@/lib/enterprise-billing";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getStripe, getStripeWebhookSecret } from "@/lib/stripe-server";

export const runtime = "nodejs";

type UserPatch = {
  account_plan: AccountPlan;
  billing_plan_id: BillingPlanId;
  stripe_customer_id?: string;
  stripe_subscription_id?: string | null;
  cloud_transcription_minutes?: number | null;
  max_transcription_minutes?: number | null;
};

// The patch may be worked out from the account as it stands, read here just
// before the write, so a decision is never made from an old copy.
async function updateUserBillingMetadata(
  userId: string,
  patchOrDecide: UserPatch | ((current: Record<string, unknown>) => UserPatch | null),
) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.auth.admin.getUserById(userId);
  if (error || !data.user) {
    throw new Error(error?.message ?? "Supabase user not found.");
  }

  const current = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const patch = typeof patchOrDecide === "function" ? patchOrDecide(current) : patchOrDecide;
  if (!patch) return;
  const { error: updateError } = await supabase.auth.admin.updateUserById(
    userId,
    {
      app_metadata: {
        ...current,
        ...patch,
        // A plan written here was bought on Walkthru's own Stripe, so it no
        // longer came from the Kal Voe suite. Left as "kalvoe_suite", ending
        // the suite plan would drop this paid plan to Free (#543).
        plan_source: null,
      },
    },
  );
  if (updateError) throw new Error(updateError.message);
}

function userIdFromSubscription(subscription: Stripe.Subscription): string | null {
  const metadata = subscription.metadata ?? {};
  return typeof metadata.supabase_user_id === "string"
    ? metadata.supabase_user_id
    : null;
}

function organizationIdFromMetadata(metadata: Stripe.Metadata | undefined): string | null {
  return typeof metadata?.organization_id === "string" ? metadata.organization_id : null;
}

function numberFromMetadata(value: string | undefined): number | null {
  if (!value || value === "unlimited") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function planPatchFromMetadata(metadata: Stripe.Metadata | undefined): Pick<
  UserPatch,
  | "account_plan"
  | "billing_plan_id"
  | "cloud_transcription_minutes"
  | "max_transcription_minutes"
> {
  const accountPlan = parseAccountPlan(metadata?.account_plan);
  const billingPlanId = parseBillingPlanId(metadata?.billing_plan_id);
  if (accountPlan === "enterprise" || billingPlanId === "enterprise") {
    return {
      account_plan: "enterprise",
      billing_plan_id: "enterprise",
      cloud_transcription_minutes: numberFromMetadata(
        metadata?.cloud_transcription_minutes,
      ),
      max_transcription_minutes: numberFromMetadata(
        metadata?.max_transcription_minutes,
      ),
    };
  }
  return {
    account_plan: "pro",
    billing_plan_id: billingPlanId.startsWith("pro_") ? billingPlanId : "pro_50",
    cloud_transcription_minutes: numberFromMetadata(
      metadata?.cloud_transcription_minutes,
    ),
    max_transcription_minutes: numberFromMetadata(
      metadata?.max_transcription_minutes,
    ),
  };
}

const FREE_PATCH: UserPatch = {
  account_plan: "free",
  billing_plan_id: "free",
  cloud_transcription_minutes: 60,
  max_transcription_minutes: 30,
};

/**
 * What a subscription's Stripe status means for access (#545).
 * - paid: active, trialing, and past_due (Stripe is still retrying the card,
 *   as the company path's "past_due" already allows);
 * - free: unpaid or paused, which still exist and can resume;
 * - ended: canceled or incomplete_expired;
 * - wait: incomplete, the first payment is still going through.
 */
function subscriptionAccess(
  status: Stripe.Subscription.Status | string,
): "paid" | "free" | "ended" | "wait" {
  if (status === "active" || status === "trialing" || status === "past_due") return "paid";
  if (status === "unpaid" || status === "paused") return "free";
  if (status === "incomplete") return "wait";
  return "ended";
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const userId =
    typeof session.client_reference_id === "string"
      ? session.client_reference_id
      : typeof session.metadata?.supabase_user_id === "string"
        ? session.metadata.supabase_user_id
        : null;
  if (!userId) return;

  const organizationId = organizationIdFromMetadata(session.metadata ?? undefined);
  if (organizationId) {
    const supabase = createSupabaseAdminClient();
    const customerId = typeof session.customer === "string" ? session.customer : null;
    const subscriptionId =
      typeof session.subscription === "string" ? session.subscription : null;
    const { data: userData } = await supabase.auth.admin.getUserById(userId);
    const { error: orgErr } = await supabase
      .from("organizations")
      .update({
        billing_status: "active",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        seat_count: Number(session.metadata?.minimum_seats ?? 3),
        updated_at: new Date().toISOString(),
      })
      .eq("id", organizationId);
    if (orgErr) throw new Error(orgErr.message);

    const { error: memberErr } = await supabase
      .from("organization_members")
      .upsert(
        {
          organization_id: organizationId,
          user_id: userId,
          email: userData.user?.email ?? null,
          role: "owner",
          status: "active",
          joined_at: new Date().toISOString(),
          removed_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,user_id" },
      );
    if (memberErr) throw new Error(memberErr.message);
  }

  const planPatch = planPatchFromMetadata(session.metadata ?? undefined);

  await updateUserBillingMetadata(userId, {
    ...planPatch,
    stripe_customer_id:
      typeof session.customer === "string" ? session.customer : undefined,
    stripe_subscription_id:
      typeof session.subscription === "string" ? session.subscription : null,
  });
}

async function handleSubscriptionChanged(subscription: Stripe.Subscription) {
  const organizationId = organizationIdFromMetadata(subscription.metadata ?? undefined);
  if (organizationId) {
    const supabase = createSupabaseAdminClient();
    const active = ["active", "trialing"].includes(subscription.status);
    const { error } = await supabase
      .from("organizations")
      .update({
        billing_status: stripeStatusToOrganizationBillingStatus(subscription.status),
        stripe_customer_id:
          typeof subscription.customer === "string" ? subscription.customer : null,
        stripe_subscription_id: active ? subscription.id : null,
        seat_count: enterpriseSeatQuantityFromSubscription(subscription),
        updated_at: new Date().toISOString(),
      })
      .eq("id", organizationId);
    if (error) throw new Error(error.message);

    // The owner's own plan follows the company subscription too, so a missed
    // checkout event can't leave them on a Kal Voe grant that ending the
    // suite plan would take away while Enterprise bills (#545). When the
    // company subscription ends, only an Enterprise plan is taken back.
    const ownerId = userIdFromSubscription(subscription);
    if (!ownerId) return;
    const access = subscriptionAccess(subscription.status);
    if (access === "wait") return;
    await updateUserBillingMetadata(ownerId, (current) => {
      if (access === "paid") {
        return {
          ...planPatchFromMetadata(subscription.metadata ?? undefined),
          stripe_customer_id:
            typeof subscription.customer === "string" ? subscription.customer : undefined,
        };
      }
      if ((current.billing_plan_id ?? current.billingPlanId) !== "enterprise") return null;
      return current.stripe_subscription_id === subscription.id
        ? { ...FREE_PATCH, stripe_subscription_id: null }
        : { ...FREE_PATCH };
    });
    return;
  }

  const userId = userIdFromSubscription(subscription);
  if (!userId) return;

  const access = subscriptionAccess(subscription.status);
  if (access === "wait") return;
  await updateUserBillingMetadata(userId, (current) => {
    const customer =
      typeof subscription.customer === "string" ? subscription.customer : undefined;
    if (access === "paid") {
      return {
        ...planPatchFromMetadata(subscription.metadata ?? undefined),
        stripe_customer_id: customer,
        stripe_subscription_id: subscription.id,
      };
    }
    // An old subscription ending (after a switch to a new one) must not
    // take away the plan the account pays for now.
    const currentSub = current.stripe_subscription_id;
    if (typeof currentSub === "string" && currentSub !== subscription.id) return null;
    return {
      ...FREE_PATCH,
      stripe_customer_id: customer,
      // Unpaid and paused subscriptions still exist and can come back.
      stripe_subscription_id: access === "free" ? subscription.id : null,
    };
  });
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { ok: false, reason: "Missing Stripe signature." },
      { status: 400 },
    );
  }

  let event: Stripe.Event;
  try {
    // The Cloudflare Pages bundle uses Stripe's asynchronous Web Crypto provider.
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      getStripeWebhookSecret(),
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        reason:
          error instanceof Error ? error.message : "Invalid webhook signature.",
      },
      { status: 400 },
    );
  }

  try {
    if (event.type === "checkout.session.completed") {
      await handleCheckoutCompleted(event.data.object);
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.paused" ||
      event.type === "customer.subscription.resumed" ||
      event.type === "customer.subscription.deleted"
    ) {
      await handleSubscriptionChanged(event.data.object);
    }
  } catch (error) {
    console.error("[stripe-webhook]", error);
    return NextResponse.json(
      { ok: false, reason: "Webhook handling failed." },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
