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

/** At most this many subscription lists run at once, so a buyer with many customers can't stall a webhook. */
const PARALLEL_LISTS = 4;

/**
 * A customer, with its current (not cancelled) subscriptions when Stripe sent
 * them along. Only the first 10 come inline; past that, has_more is set.
 */
type UserCustomer = { id: string; subscriptions?: Page<Stripe.Subscription> | null };

/**
 * The user's Stripe customers: the ids we know, plus any found by email. A
 * checkout made with customer_email makes a new customer each time, so the
 * email search also brings each customer's current subscriptions in the same
 * call: one Stripe call covers them all, however many there are.
 */
async function findCustomersWithSubscriptions(
  stripe: Stripe,
  { email, customerIds }: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<UserCustomer[]> {
  const found = new Map<string, UserCustomer>();
  if (email) {
    const customers = await listAll((startingAfter) =>
      stripe.customers.list({
        email,
        limit: 100,
        expand: ["data.subscriptions"],
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      }),
    );
    for (const customer of customers) found.set(customer.id, customer as UserCustomer);
  }
  for (const id of customerIds) {
    if (typeof id === "string" && id.length > 0 && !found.has(id)) found.set(id, { id });
  }
  return [...found.values()];
}

export async function findUserCustomers(
  stripe: Stripe,
  options: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<string[]> {
  return (await findCustomersWithSubscriptions(stripe, options)).map((customer) => customer.id);
}

/** Runs fn over items with at most `limit` at once, keeping their order. */
async function mapBounded<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Every current subscription of these customers that belongs to the user.
 * Cancelled ones are left out: they never give a plan, and an account's
 * history of them grows without end, which would push a full list past the
 * page cap. List calls read Stripe's own records, so a subscription made a
 * moment ago is already there (search would lag).
 */
export async function listCustomerSubscriptions(
  stripe: Stripe,
  userId: string,
  customers: Array<string | UserCustomer>,
): Promise<SubscriptionSummary[]> {
  const lists = await mapBounded(customers, PARALLEL_LISTS, async (entry) => {
    const customer = typeof entry === "string" ? { id: entry } : entry;
    const inline = customer.subscriptions;
    if (inline && Array.isArray(inline.data) && !inline.has_more) return inline.data;
    return listAll((startingAfter) =>
      stripe.subscriptions.list({
        customer: customer.id,
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      }),
    );
  });
  const subscriptions: SubscriptionSummary[] = [];
  for (const sub of lists.flat()) {
    const summary = summarizeSubscription(sub);
    if (summary.metadata.supabase_user_id === userId) subscriptions.push(summary);
  }
  return subscriptions;
}

export async function listUserSubscriptions(
  stripe: Stripe,
  userId: string,
  options: { email?: string | null; customerIds: Array<string | null | undefined> },
): Promise<SubscriptionSummary[]> {
  return listCustomerSubscriptions(stripe, userId, await findCustomersWithSubscriptions(stripe, options));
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
  let changed = false;
  let lastPatch: UserPlanPatch | null = null;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    // Customers are found again each round: a checkout running meanwhile
    // (a company plan, say) can make a new one, and a round that missed it
    // would save an older plan as if it were current.
    const { email, meta: current } = await readAccount(userId);
    const customers = await findCustomersWithSubscriptions(stripe, {
      email,
      customerIds: [...extraCustomerIds, current.stripe_customer_id as string | undefined],
    });
    const subscriptions = await listCustomerSubscriptions(stripe, userId, customers);
    const { meta: latest } = await readAccount(userId);
    const patch = pendingPatch(userId, subscriptions, latest);
    if (!patch) {
      return { changed, patch: lastPatch ?? planFromSubscriptions(userId, subscriptions, latest), subscriptions };
    }
    const { error } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: { ...latest, ...patch, plan_source: null },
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
