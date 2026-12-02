import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Grok's review of #555, items 2, 5 and 7: customers found again each round,
// only current subscriptions listed, and a bounded number of Stripe calls.

const db = vi.hoisted(() => ({
  meta: {} as Record<string, unknown>,
  writes: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/stripe-server", () => ({ getStripe: () => { throw new Error("pass a fake Stripe"); } }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "a@example.com", app_metadata: { ...db.meta } } },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          db.meta = attrs.app_metadata;
          db.writes.push(attrs.app_metadata);
          return { error: null };
        },
      },
    },
  }),
}));

import { listUserSubscriptions, reconcileUserPlan } from "./walkthru-stripe-sync";

type Sub = { id: string; status: string; created: number; customer: string; metadata: Record<string, string>; items: { data: never[] } };

const user = "user-1";
const pro = (id: string, created: number, customer: string, plan = "pro_100", status = "active"): Sub => ({
  id,
  status,
  created,
  customer,
  metadata: { supabase_user_id: user, account_plan: "pro", billing_plan_id: plan },
  items: { data: [] },
});
const company = (id: string, created: number, customer: string): Sub => ({
  id,
  status: "active",
  created,
  customer,
  metadata: { supabase_user_id: user, organization_id: "org-1", account_plan: "enterprise", billing_plan_id: "enterprise" },
  items: { data: [] },
});

beforeEach(() => {
  db.meta = {};
  db.writes = [];
});

describe("customers found again each round (B-e)", () => {
  it("a company checkout that makes a new customer mid-sync is seen, not saved over by the older plan", async () => {
    // Round 1 sees only the Pro customer. By round 2 the company checkout
    // has made a second customer with an active company plan.
    let customerLists = 0;
    const stripe = {
      customers: {
        list: async () => {
          customerLists += 1;
          return {
            data: customerLists === 1 ? [{ id: "cus_pro" }] : [{ id: "cus_pro" }, { id: "cus_org" }],
            has_more: false,
          };
        },
      },
      subscriptions: {
        list: async ({ customer }: { customer: string }) => ({
          data: customer === "cus_pro" ? [pro("sub_pro", 1, "cus_pro")] : [company("sub_org", 2, "cus_org")],
          has_more: false,
        }),
      },
    } as unknown as Stripe;
    await reconcileUserPlan(user, { stripe });
    expect(customerLists).toBeGreaterThan(1);
    expect(db.meta).toMatchObject({ account_plan: "enterprise", stripe_subscription_id: "sub_org", stripe_customer_id: "cus_org" });
  });
});

describe("only current subscriptions, in few calls (B-5, B-7)", () => {
  it("never asks Stripe for every status, so a long cancelled history can't hit the page cap", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const stripe = {
      customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
      subscriptions: {
        list: async (params: Record<string, unknown>) => {
          calls.push(params);
          return { data: [pro("sub_1", 1, "cus_1")], has_more: false };
        },
      },
    } as unknown as Stripe;
    await listUserSubscriptions(stripe, user, { email: "a@example.com", customerIds: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0].status).toBeUndefined();
  });

  it("takes subscriptions from the customer search itself: one Stripe call for many customers", async () => {
    const customerParams: Array<Record<string, unknown>> = [];
    const subscriptionsList = vi.fn();
    const customers = Array.from({ length: 30 }, (_, n) => ({
      id: `cus_${n}`,
      subscriptions: { data: n === 29 ? [pro("sub_new", 29, "cus_29", "pro_150")] : [], has_more: false },
    }));
    const stripe = {
      customers: {
        list: async (params: Record<string, unknown>) => {
          customerParams.push(params);
          return { data: customers, has_more: false };
        },
      },
      subscriptions: { list: subscriptionsList },
    } as unknown as Stripe;
    const found = await listUserSubscriptions(stripe, user, { email: "a@example.com", customerIds: [] });
    expect(found.map((sub) => sub.id)).toEqual(["sub_new"]);
    expect(customerParams[0].expand).toEqual(["data.subscriptions"]);
    expect(subscriptionsList).not.toHaveBeenCalled();
  });

  it("lists a customer's subscriptions separately only when the inline list is cut short", async () => {
    const listed: string[] = [];
    const stripe = {
      customers: {
        list: async () => ({
          data: [
            { id: "cus_a", subscriptions: { data: [pro("s1", 1, "cus_a")], has_more: true } },
            { id: "cus_b", subscriptions: { data: [], has_more: false } },
          ],
          has_more: false,
        }),
      },
      subscriptions: {
        list: async ({ customer }: { customer: string }) => {
          listed.push(customer);
          return { data: customer === "cus_a" ? [pro("s1", 1, "cus_a"), pro("s2", 2, "cus_a")] : [], has_more: false };
        },
      },
    } as unknown as Stripe;
    const found = await listUserSubscriptions(stripe, user, { email: "a@example.com", customerIds: ["cus_old"] });
    // cus_old (a stored id the email search didn't return) has no inline list either.
    expect(listed.sort()).toEqual(["cus_a", "cus_old"]);
    expect(found.map((sub) => sub.id).sort()).toEqual(["s1", "s2"]);
  });

  it("runs at most four subscription lists at once", async () => {
    let inFlight = 0;
    let most = 0;
    const stripe = {
      customers: { list: async () => ({ data: [], has_more: false }) },
      subscriptions: {
        list: async () => {
          inFlight += 1;
          most = Math.max(most, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 5));
          inFlight -= 1;
          return { data: [], has_more: false };
        },
      },
    } as unknown as Stripe;
    const ids = Array.from({ length: 12 }, (_, n) => `cus_${n}`);
    await listUserSubscriptions(stripe, user, { email: null, customerIds: ids });
    expect(most).toBe(4);
  });
});

describe("a cancelled plan with a new checkout still going through", () => {
  it("ends the cancelled plan instead of waiting on the checkout", async () => {
    db.meta = { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_old", stripe_customer_id: "cus_1" };
    // sub_old was cancelled, so it is no longer listed; only the new checkout is.
    const stripe = {
      customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
      subscriptions: {
        list: async () => ({ data: [pro("sub_new", 2, "cus_1", "pro_150", "incomplete")], has_more: false }),
      },
    } as unknown as Stripe;
    await reconcileUserPlan(user, { stripe });
    expect(db.meta).toMatchObject({ account_plan: "free", billing_plan_id: "free" });
  });

  it("still waits when the stored plan is the one going through", async () => {
    db.meta = { account_plan: "free", billing_plan_id: "free" };
    const stripe = {
      customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
      subscriptions: {
        list: async () => ({ data: [pro("sub_new", 2, "cus_1", "pro_150", "incomplete")], has_more: false }),
      },
    } as unknown as Stripe;
    await reconcileUserPlan(user, { stripe });
    expect(db.writes).toEqual([]);
  });
});
