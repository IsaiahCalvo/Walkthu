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
// lost to a stale copy (#545). Anything in doubt throws, so nothing is
// written from a partial picture: the webhook answers 500 and Stripe sends
// the event again.

/** More pages than this is not a real account: stop rather than guess. */
const MAX_PAGES = 20;
/** Rounds of write-then-check before giving up on a busy account. */
const MAX_ROUNDS = 3;

export function summarizeSubscription(sub: Stripe.Subscription): SubscriptionSummary {
  return {
    id: sub.id,
    status: sub.status,
    created: sub.created,
    customer: typeof sub.customer === "string" ? sub.customer : (sub.customer?.id ?? null),
    metadata: (sub.metadata ?? {}) as Record<string, string | undefined>,
    itemQuantities: (sub.items?.data ?? []).map((item) => item.quantity ?? 0),
  };
}

type Page<T> = { data: T[]; has_more?: boolean };

/** Every item of a Stripe list, page by page. Throws if it can't finish. */
async function listAll<T extends { id: string }>(
  fetchPage: (startingAfter: string | undefined) => Promise<Page<T>>,
): Promise<T[]> {
  const items: T[] = [];
  let startingAfter: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await fetchPage(startingAfter);
    if (!result || !Array.isArray(result.data)) throw new Error("Stripe answered without a list.");
    items.push(...result.data);
    if (!result.has_more) return items;
    const last = result.data.at(-1);
    if (!last) throw new Error("Stripe said there is more but sent nothing.");
    startingAfter = last.id;
  }
  throw new Error(`Stripe list ran past ${MAX_PAGES} pages.`);
}

/** The user's Stripe customers: the ids we know, plus any found by email. */
export async function findUserCustomers(
  stripe: Stripe,
  { email, customerIds }: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<string[]> {
  const customers = new Set(
    customerIds.filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  if (email) {
    // A checkout made with customer_email makes a new customer each time.
    const found = await listAll((startingAfter) =>
      stripe.customers.list({ email, limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) }),
    );
    for (const customer of found) customers.add(customer.id);
  }
  return [...customers];
}

/**
 * Every subscription of these customers that belongs to the user. List calls
 * read Stripe's own records, so a subscription made a moment ago is already
 * there (search would lag).
 */
export async function listCustomerSubscriptions(
  stripe: Stripe,
  userId: string,
  customers: string[],
): Promise<SubscriptionSummary[]> {
  const subscriptions: SubscriptionSummary[] = [];
  for (const customer of customers) {
    const all = await listAll((startingAfter) =>
      stripe.subscriptions.list({
        customer,
        status: "all",
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      }),
    );
    for (const sub of all) {
      const summary = summarizeSubscription(sub);
      if (summary.metadata.supabase_user_id === userId) subscriptions.push(summary);
    }
  }
  return subscriptions;
}

export async function listUserSubscriptions(
  stripe: Stripe,
  userId: string,
  options: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<SubscriptionSummary[]> {
  return listCustomerSubscriptions(stripe, userId, await findUserCustomers(stripe, options));
}

export type ReconcileResult = {
  changed: boolean;
  patch: UserPlanPatch | null;
  subscriptions: SubscriptionSummary[];
};

async function readAccount(userId: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(error?.message ?? "Supabase user not found.");
  return {
    email: data.user.email ?? null,
    meta: (data.user.app_metadata ?? {}) as Record<string, unknown>,
  };
}

/** The patch to write now, or null when the account already matches. */
function pendingPatch(userId: string, subscriptions: SubscriptionSummary[], current: Record<string, unknown>) {
  const patch = planFromSubscriptions(userId, subscriptions, current);
  if (!patch) return null;
  const changes = patchChangesAccount(current, patch) || (current.plan_source ?? null) !== null;
  return changes ? patch : null;
}

/**
 * Write the plan the user's Walkthru subscriptions give, then list them again
 * and check the saved plan still matches. Supabase can't write "only if
 * unchanged", so two calls running at once could otherwise leave the one
 * that read Stripe first as the last save. Each call checks after its own
 * save, so the last one to finish always leaves Stripe's current answer. A
 * plan written here came from Walkthru's own Stripe, so it no longer counts
 * as a Kal Voe suite plan.
 */
export async function reconcileUserPlan(
  userId: string,
  { stripe = getStripe(), extraCustomerIds = [] }: { stripe?: Stripe; extraCustomerIds?: Array<string | null | undefined> } = {},
): Promise<ReconcileResult> {
  const admin = createSupabaseAdminClient();
  const first = await readAccount(userId);
  const customers = await findUserCustomers(stripe, {
    email: first.email,
    customerIds: [...extraCustomerIds, first.meta.stripe_customer_id as string | undefined],
  });

  let changed = false;
  let lastPatch: UserPlanPatch | null = null;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const subscriptions = await listCustomerSubscriptions(stripe, userId, customers);
    const { meta: current } = await readAccount(userId);
    const patch = pendingPatch(userId, subscriptions, current);
    if (!patch) {
      return { changed, patch: lastPatch ?? planFromSubscriptions(userId, subscriptions, current), subscriptions };
    }
    const { error } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: { ...current, ...patch, plan_source: null },
    });
    if (error) throw new Error(error.message);
    changed = true;
    lastPatch = patch;
  }
  throw new Error("The plan kept changing while it was being saved.");
}

/**
 * Whether the user pays for Walkthru on Walkthru's own Stripe right now.
 * "unknown" whenever that can't be told for sure: no Stripe key, Stripe
 * unreachable, or a list that would not finish.
 */
export async function walkthruStripeStanding(
  userId: string,
  { email, customerIds, env = process.env }: {
    email?: string | null;
    customerIds: Array<string | null | undefined>;
    env?: Record<string, string | undefined>;
  },
): Promise<"paid" | "none" | "unknown"> {
  if (!env.STRIPE_SECRET_KEY) return "unknown";
  try {
    const subscriptions = await listUserSubscriptions(getStripe(), userId, { email, customerIds });
    return subscriptions.some((sub) => subscriptionAccess(sub.status) === "paid") ? "paid" : "none";
  } catch (cause) {
    console.error("walkthru-stripe: could not list subscriptions", cause);
    return "unknown";
  }
}
