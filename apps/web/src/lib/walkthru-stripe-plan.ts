import {
  parseAccountPlan,
  parseBillingPlanId,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";

// Which plan an account holds, worked out from its subscriptions on
// Walkthru's own Stripe as they stand now, not from the one event that
// arrived. Stripe sends events late, twice and out of order, so trusting an
// event's own copy let an old subscription overwrite the new one, a late
// "incomplete" undo a finished checkout, and a company plan ending drop a
// Pro plan the person still paid for (#545).

export type UserPlanPatch = {
  account_plan: AccountPlan;
  billing_plan_id: BillingPlanId;
  plan_source?: null;
  stripe_customer_id?: string;
  stripe_subscription_id?: string | null;
  cloud_transcription_minutes?: number | null;
  max_transcription_minutes?: number | null;
};

export type SubscriptionSummary = {
  id: string;
  status: string;
  created: number;
  customer: string | null;
  metadata: Record<string, string | undefined>;
  /** Quantity of each line item (company seats). */
  itemQuantities?: number[];
};

export const FREE_PLAN_PATCH: UserPlanPatch = {
  account_plan: "free",
  billing_plan_id: "free",
  cloud_transcription_minutes: 60,
  max_transcription_minutes: 30,
};

/**
 * What a subscription's Stripe status means for access.
 * - paid: active, trialing, and past_due (Stripe is still retrying the card);
 * - free: unpaid or paused, which still exist and can resume;
 * - ended: canceled or incomplete_expired;
 * - wait: incomplete, the first payment is still going through.
 */
export function subscriptionAccess(status: string): "paid" | "free" | "ended" | "wait" {
  if (status === "active" || status === "trialing" || status === "past_due") return "paid";
  if (status === "unpaid" || status === "paused") return "free";
  if (status === "incomplete") return "wait";
  return "ended";
}

function numberFromMetadata(value: string | undefined): number | null {
  if (!value || value === "unlimited") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isEnterprise(metadata: Record<string, string | undefined>) {
  return (
    parseAccountPlan(metadata.account_plan) === "enterprise" ||
    parseBillingPlanId(metadata.billing_plan_id) === "enterprise" ||
    typeof metadata.organization_id === "string"
  );
}

export function planPatchFromMetadata(
  metadata: Record<string, string | undefined> | undefined,
): Pick<
  UserPlanPatch,
  "account_plan" | "billing_plan_id" | "cloud_transcription_minutes" | "max_transcription_minutes"
> {
  const meta = metadata ?? {};
  if (isEnterprise(meta)) {
    return {
      account_plan: "enterprise",
      billing_plan_id: "enterprise",
      cloud_transcription_minutes: numberFromMetadata(meta.cloud_transcription_minutes),
      max_transcription_minutes: numberFromMetadata(meta.max_transcription_minutes),
    };
  }
  const billingPlanId = parseBillingPlanId(meta.billing_plan_id);
  return {
    account_plan: "pro",
    billing_plan_id: billingPlanId.startsWith("pro_") ? billingPlanId : "pro_50",
    cloud_transcription_minutes: numberFromMetadata(meta.cloud_transcription_minutes),
    max_transcription_minutes: numberFromMetadata(meta.max_transcription_minutes),
  };
}

function newest(subs: SubscriptionSummary[]) {
  return [...subs].sort((a, b) => b.created - a.created)[0];
}

/**
 * The plan a user's Walkthru subscriptions give them, or null to leave the
 * account as it is. A paid company (Enterprise) subscription wins, then the
 * newest paid Pro one. With none paid, the account is Free; it keeps the id
 * of an unpaid or paused subscription so it can resume. While the only
 * subscription is still taking its first payment, nothing changes. An
 * account on a Kal Voe suite plan is left to the suite when no Walkthru
 * subscription pays.
 */
export function planFromSubscriptions(
  userId: string,
  subscriptions: SubscriptionSummary[],
  current: Record<string, unknown>,
): UserPlanPatch | null {
  const mine = subscriptions.filter((sub) => sub.metadata.supabase_user_id === userId);
  const paid = mine.filter((sub) => subscriptionAccess(sub.status) === "paid");
  const chosen = newest(paid.filter((sub) => isEnterprise(sub.metadata))) ?? newest(paid);
  if (chosen) {
    return {
      ...planPatchFromMetadata(chosen.metadata),
      plan_source: null,
      ...(chosen.customer ? { stripe_customer_id: chosen.customer } : {}),
      stripe_subscription_id: chosen.id,
    };
  }

  // Only a first payment still going through: change nothing yet. Unless the
  // plan stored now came from a subscription no longer listed (cancelled):
  // that plan has ended whatever the new checkout does.
  const storedId = typeof current.stripe_subscription_id === "string" ? current.stripe_subscription_id : null;
  if (
    mine.length > 0 &&
    mine.every((sub) => subscriptionAccess(sub.status) === "wait") &&
    (!storedId || mine.some((sub) => sub.id === storedId))
  ) {
    return null;
  }
  if (current.plan_source === "kalvoe_suite") return null;

  const resumable = newest(mine.filter((sub) => subscriptionAccess(sub.status) === "free"));
  return { ...FREE_PLAN_PATCH, stripe_subscription_id: resumable?.id ?? null };
}

/** Whether writing the patch would change anything the account holds. */
export function patchChangesAccount(current: Record<string, unknown>, patch: UserPlanPatch) {
  return Object.entries(patch).some(([key, value]) => (current[key] ?? null) !== (value ?? null));
}
