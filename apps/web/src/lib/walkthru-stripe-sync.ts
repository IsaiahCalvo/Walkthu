import "server-only";

import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getStripe } from "@/lib/stripe-server";
import {
  patchChangesAccount,
  planFromSubscriptions,
  subscriptionAccess,
  type SubscriptionSummary,
  type UserPlanPatch,
} from "@/lib/walkthru-stripe-plan";

// Sets a user's plan from their subscriptions on Walkthru's own Stripe as
// they stand now (see walkthru-stripe-plan.ts). The Stripe webhook calls it
// for every subscription event, and suite sync calls it before and after it
// takes a Kal Voe plan back, so a plan bought on Walkthru's Stripe is never
// lost to a stale copy (#545).

export function summarizeSubscription(sub: Stripe.Subscription): SubscriptionSummary {
  return {
    id: sub.id,
    status: sub.status,
    created: sub.created,
    customer: typeof sub.customer === "string" ? sub.customer : (sub.customer?.id ?? null),
    metadata: (sub.metadata ?? {}) as Record<string, string | undefined>,
  };
}

/**
 * Every subscription on Walkthru's Stripe that belongs to the user. A
 * checkout made with customer_email makes a new Stripe customer each time, so
 * the user's customers are found by email as well as by the ids we know.
 * List calls read Stripe's own records, so a subscription made a moment ago
 * is already there (search would lag).
 */
export async function listUserSubscriptions(
  stripe: Stripe,
  userId: string,
  { email, customerIds }: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<SubscriptionSummary[]> {
  const customers = new Set(customerIds.filter((id): id is string => typeof id === "string" && id.length > 0));
  if (email) {
    const found = await stripe.customers.list({ email, limit: 100 });
    for (const customer of found.data) customers.add(customer.id);
  }
  const subscriptions: SubscriptionSummary[] = [];
  for (const customer of customers) {
    const page = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
    for (const sub of page.data) {
      const summary = summarizeSubscription(sub);
      if (summary.metadata.supabase_user_id === userId) subscriptions.push(summary);
    }
  }
  return subscriptions;
}

export type ReconcileResult =
  | { changed: false; patch: UserPlanPatch | null; subscriptions: SubscriptionSummary[] }
  | { changed: true; patch: UserPlanPatch; subscriptions: SubscriptionSummary[] };

/**
 * Read the account, list its Walkthru subscriptions, read the account again
 * and write the plan they give, if it differs. A plan written here came from
 * Walkthru's own Stripe, so it no longer counts as a Kal Voe suite plan.
 */
export async function reconcileUserPlan(
  userId: string,
  { stripe = getStripe(), extraCustomerIds = [] }: { stripe?: Stripe; extraCustomerIds?: Array<string | null | undefined> } = {},
): Promise<ReconcileResult> {
  const admin = createSupabaseAdminClient();
  const first = await admin.auth.admin.getUserById(userId);
  if (first.error || !first.data.user) {
    throw new Error(first.error?.message ?? "Supabase user not found.");
  }
  const firstMeta = (first.data.user.app_metadata ?? {}) as Record<string, unknown>;
  const subscriptions = await listUserSubscriptions(stripe, userId, {
    email: first.data.user.email,
    customerIds: [...extraCustomerIds, firstMeta.stripe_customer_id as string | undefined],
  });

  const fresh = await admin.auth.admin.getUserById(userId);
  if (fresh.error || !fresh.data.user) {
    throw new Error(fresh.error?.message ?? "Supabase user not found.");
  }
  const current = (fresh.data.user.app_metadata ?? {}) as Record<string, unknown>;
  const patch = planFromSubscriptions(userId, subscriptions, current);
  if (!patch) return { changed: false, patch: null, subscriptions };
  const changes = patchChangesAccount(current, patch) || (current.plan_source ?? null) !== null;
  if (!changes) return { changed: false, patch, subscriptions };

  const { error } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...current, ...patch, plan_source: null },
  });
  if (error) throw new Error(error.message);
  return { changed: true, patch, subscriptions };
}

/**
 * Whether the user pays for Walkthru on Walkthru's own Stripe right now.
 * "unknown" when Stripe can't be reached; "none" when Walkthru has no Stripe
 * set up at all (no Walkthru subscription can exist then).
 */
export async function walkthruStripeStanding(
  userId: string,
  { email, customerIds, env = process.env }: {
    email?: string | null;
    customerIds: Array<string | null | undefined>;
    env?: Record<string, string | undefined>;
  },
): Promise<"paid" | "none" | "unknown"> {
  if (!env.STRIPE_SECRET_KEY) return "none";
  try {
    const subscriptions = await listUserSubscriptions(getStripe(), userId, { email, customerIds });
    return subscriptions.some((sub) => subscriptionAccess(sub.status) === "paid") ? "paid" : "none";
  } catch (cause) {
    console.error("walkthru-stripe: could not list subscriptions", cause);
    return "unknown";
  }
}
