import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
  enterpriseSeatQuantityFromSubscription,
  stripeStatusToOrganizationBillingStatus,
} from "@/lib/enterprise-billing";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getStripe, getStripeWebhookSecret } from "@/lib/stripe-server";
import { subscriptionAccess, type SubscriptionSummary } from "@/lib/walkthru-stripe-plan";
import { reconcileUserPlan, summarizeSubscription } from "@/lib/walkthru-stripe-sync";

export const runtime = "nodejs";

// Every event only says "something changed for this user": the plan itself is
// set from their subscriptions as Stripe holds them now (reconcileUserPlan),
// so events that arrive late, twice or out of order can't leave the account on
// the wrong plan (#545).

function userIdFromSubscription(subscription: Stripe.Subscription): string | null {
  const metadata = subscription.metadata ?? {};
  return typeof metadata.supabase_user_id === "string"
    ? metadata.supabase_user_id
    : null;
}

function organizationIdFromMetadata(metadata: Stripe.Metadata | undefined): string | null {
  return typeof metadata?.organization_id === "string" ? metadata.organization_id : null;
}

async function handleCheckoutCompleted(stripe: Stripe, session: Stripe.Checkout.Session) {
  const userId =
    typeof session.client_reference_id === "string"
      ? session.client_reference_id
      : typeof session.metadata?.supabase_user_id === "string"
        ? session.metadata.supabase_user_id
        : null;
  if (!userId) return;

  const organizationId = organizationIdFromMetadata(session.metadata ?? undefined);
  if (organizationId && (session.payment_status === "paid" || session.payment_status === "no_payment_required")) {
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

  await reconcileUserPlan(userId, {
    stripe,
    extraCustomerIds: [typeof session.customer === "string" ? session.customer : null],
  });
}

async function handleSubscriptionChanged(stripe: Stripe, event: Stripe.Subscription) {
  // The event's copy can be old, so nothing is taken from it but who it is
  // about. The user's plan comes from their subscriptions as Stripe holds
  // them now, and the company row from the same fresh list.
  const userId = userIdFromSubscription(event);
  let fresh: SubscriptionSummary | undefined;
  if (userId) {
    const result = await reconcileUserPlan(userId, {
      stripe,
      extraCustomerIds: [typeof event.customer === "string" ? event.customer : null],
    });
    fresh = result.subscriptions.find((sub) => sub.id === event.id);
  }

  // Which company it is comes from the fresh copy too. The event's copy only
  // says whether a fetch is worth making when the list didn't have it (a
  // cancelled subscription, or one with no user on it).
  if (!fresh && !organizationIdFromMetadata(event.metadata ?? undefined)) return;
  fresh ??= summarizeSubscription(await stripe.subscriptions.retrieve(event.id));
  const organizationId = organizationIdFromMetadata(fresh.metadata as Stripe.Metadata);
  if (!organizationId) return;
  const access = subscriptionAccess(fresh.status);
  // A first payment still going through says nothing new about the
  // company; a late "incomplete" must not undo a finished checkout.
  if (access === "wait") return;
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      billing_status: stripeStatusToOrganizationBillingStatus(fresh.status),
      stripe_customer_id: fresh.customer,
      // Kept while the subscription exists (past_due, unpaid, paused).
      stripe_subscription_id: access === "ended" ? null : fresh.id,
      seat_count: enterpriseSeatQuantityFromSubscription({
        items: { data: (fresh.itemQuantities ?? []).map((quantity) => ({ quantity })) },
      }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", organizationId);
  if (error) throw new Error(error.message);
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
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await handleCheckoutCompleted(stripe, event.data.object);
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.paused" ||
      event.type === "customer.subscription.resumed" ||
      event.type === "customer.subscription.deleted"
    ) {
      await handleSubscriptionChanged(stripe, event.data.object);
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
