import { describe, expect, it } from "vitest";
import {
  patchChangesAccount,
  planFromSubscriptions,
  subscriptionAccess,
  type SubscriptionSummary,
} from "./walkthru-stripe-plan";

const user = "user-1";

function sub(id: string, status: string, created: number, plan: Record<string, string> = {}): SubscriptionSummary {
  return {
    id,
    status,
    created,
    customer: "cus_1",
    metadata: { supabase_user_id: user, account_plan: "pro", billing_plan_id: "pro_100", ...plan },
  };
}

const company = { account_plan: "enterprise", billing_plan_id: "enterprise", organization_id: "org-1" };
const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };

describe("subscriptionAccess", () => {
  it("treats a late payment as still paid, unpaid and paused as free, incomplete as wait", () => {
    expect(["active", "trialing", "past_due"].map(subscriptionAccess)).toEqual(["paid", "paid", "paid"]);
    expect(["unpaid", "paused"].map(subscriptionAccess)).toEqual(["free", "free"]);
    expect(subscriptionAccess("incomplete")).toBe("wait");
    expect(["canceled", "incomplete_expired"].map(subscriptionAccess)).toEqual(["ended", "ended"]);
  });
});

describe("planFromSubscriptions (#545)", () => {
  it("an older paid subscription never overrides the newest one", () => {
    const patch = planFromSubscriptions(user, [
      sub("sub_old", "active", 100, { billing_plan_id: "pro_50" }),
      sub("sub_new", "active", 200, { billing_plan_id: "pro_150" }),
    ], {});
    expect(patch).toMatchObject({ billing_plan_id: "pro_150", stripe_subscription_id: "sub_new" });
  });

  it("an old subscription ending keeps the plan of the one still paid", () => {
    const patch = planFromSubscriptions(user, [sub("sub_old", "canceled", 100), sub("sub_new", "past_due", 200)], {});
    expect(patch).toMatchObject({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_new" });
  });

  it("a company subscription wins while it pays; when it ends, the Pro plan still paid comes back", () => {
    const pro = sub("sub_pro", "active", 100);
    expect(planFromSubscriptions(user, [pro, sub("sub_org", "active", 200, company)], {})).toMatchObject({
      account_plan: "enterprise",
      stripe_subscription_id: "sub_org",
    });
    expect(planFromSubscriptions(user, [pro, sub("sub_org", "canceled", 200, company)], {})).toMatchObject({
      account_plan: "pro",
      billing_plan_id: "pro_100",
      stripe_subscription_id: "sub_pro",
    });
  });

  it("with nothing paid the account is Free, keeping an unpaid or paused subscription to resume", () => {
    expect(planFromSubscriptions(user, [sub("sub_1", "unpaid", 100)], {})).toMatchObject({
      account_plan: "free",
      stripe_subscription_id: "sub_1",
    });
    expect(planFromSubscriptions(user, [sub("sub_1", "canceled", 100)], {})).toMatchObject({
      account_plan: "free",
      stripe_subscription_id: null,
    });
  });

  it("leaves a Kal Voe suite plan to the suite when no Walkthru subscription pays", () => {
    expect(planFromSubscriptions(user, [sub("sub_1", "canceled", 100)], suiteGrant)).toBeNull();
    expect(planFromSubscriptions(user, [sub("sub_1", "paused", 100)], suiteGrant)).toBeNull();
  });

  it("changes nothing while the only subscription is taking its first payment", () => {
    expect(planFromSubscriptions(user, [sub("sub_1", "incomplete", 100)], { account_plan: "free" })).toBeNull();
  });

  it("ignores subscriptions of other users on the same customer", () => {
    const other = { ...sub("sub_x", "active", 300), metadata: { supabase_user_id: "user-2", billing_plan_id: "pro_150" } };
    expect(planFromSubscriptions(user, [other], {})).toMatchObject({ account_plan: "free" });
  });
});

describe("patchChangesAccount", () => {
  it("is false only when every field already matches", () => {
    const patch = { account_plan: "pro" as const, billing_plan_id: "pro_100" as const, stripe_subscription_id: "sub_1" };
    expect(patchChangesAccount({ account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1" }, patch)).toBe(false);
    expect(patchChangesAccount({ account_plan: "pro", billing_plan_id: "pro_50", stripe_subscription_id: "sub_1" }, patch)).toBe(true);
  });
});
