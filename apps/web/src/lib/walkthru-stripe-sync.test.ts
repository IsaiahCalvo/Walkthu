import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  meta: {} as Record<string, unknown>,
  writes: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/stripe-server", () => ({ getStripe: () => fakeStripe() }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "a@example.com", app_metadata: db.meta } },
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

import {
  listUserSubscriptions,
  reconcileUserPlan,
  walkthruStripeStanding,
} from "./walkthru-stripe-sync";

type Sub = { id: string; status: string; created: number; customer: string; metadata: Record<string, string>; items: { data: never[] } };

const user = "user-1";
const pro = (id: string, created: number, plan = "pro_100", customer = "cus_1", status = "active"): Sub => ({
  id,
  status,
  created,
  customer,
  metadata: { supabase_user_id: user, account_plan: "pro", billing_plan_id: plan },
  items: { data: [] },
});
const company = (id: string, created: number, customer: string, status = "active"): Sub => ({
  id,
  status,
  created,
  customer,
  metadata: { supabase_user_id: user, organization_id: "org-1", account_plan: "enterprise", billing_plan_id: "enterprise" },
  items: { data: [] },
});

let stripeState: {
  customers: string[];
  subs: () => Sub[];
  pageSize: number;
  failList?: boolean;
};

function page<T extends { id: string }>(all: T[], startingAfter: string | undefined, size: number) {
  const from = startingAfter ? all.findIndex((item) => item.id === startingAfter) + 1 : 0;
  const data = all.slice(from, from + size);
  return { data, has_more: from + size < all.length };
}

function fakeStripe() {
  return {
    customers: {
      list: async ({ starting_after }: { starting_after?: string }) =>
        page(stripeState.customers.map((id) => ({ id })), starting_after, stripeState.pageSize),
    },
    subscriptions: {
      list: async ({ customer, starting_after }: { customer: string; starting_after?: string }) => {
        if (stripeState.failList) throw new Error("Stripe is down");
        return page(stripeState.subs().filter((sub) => sub.customer === customer), starting_after, stripeState.pageSize);
      },
    },
  } as unknown as Stripe;
}

beforeEach(() => {
  db.meta = {};
  db.writes = [];
  stripeState = { customers: ["cus_1"], subs: () => [], pageSize: 100 };
});

describe("listing", () => {
  it("pages through every customer and subscription, not just the first page", async () => {
    stripeState.pageSize = 2;
    stripeState.customers = ["cus_1", "cus_2", "cus_3"];
    const subs = [pro("s1", 1), pro("s2", 2), pro("s3", 3), pro("s4", 4, "pro_150", "cus_3")];
    stripeState.subs = () => subs;
    const found = await listUserSubscriptions(fakeStripe(), user, { email: "a@example.com", customerIds: [] });
    expect(found.map((sub) => sub.id).sort()).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("throws on a list that says there is more but sends nothing, so nothing is written from it", async () => {
    const broken = {
      customers: { list: async () => ({ data: [], has_more: true }) },
      subscriptions: { list: async () => ({ data: [], has_more: false }) },
    } as unknown as Stripe;
    await expect(listUserSubscriptions(broken, user, { email: "a@example.com", customerIds: [] })).rejects.toThrow();
  });

  it("throws on a list that never ends", async () => {
    let n = 0;
    const endless = {
      customers: { list: async () => ({ data: [{ id: `cus_${(n += 1)}` }], has_more: true }) },
      subscriptions: { list: async () => ({ data: [], has_more: false }) },
    } as unknown as Stripe;
    await expect(listUserSubscriptions(endless, user, { email: "a@example.com", customerIds: [] })).rejects.toThrow(/pages/);
  });
});

describe("reconcileUserPlan", () => {
  it("a Pro plan and a company plan on different customers: the company plan wins", async () => {
    stripeState.customers = ["cus_pro", "cus_org"];
    stripeState.subs = () => [pro("sub_pro", 1, "pro_100", "cus_pro"), company("sub_org", 2, "cus_org")];
    await reconcileUserPlan(user, { stripe: fakeStripe() });
    expect(db.meta).toMatchObject({ account_plan: "enterprise", stripe_subscription_id: "sub_org", stripe_customer_id: "cus_org" });
  });

  it("writes nothing when Stripe can't be read", async () => {
    db.meta = { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1" };
    stripeState.failList = true;
    await expect(reconcileUserPlan(user, { stripe: fakeStripe() })).rejects.toThrow();
    expect(db.writes).toEqual([]);
  });

  it("writes nothing from a short page: a missing second page is never read as Free", async () => {
    db.meta = { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" };
    const short = {
      customers: { list: async () => ({ data: [{ id: "cus_1" }], has_more: false }) },
      subscriptions: { list: async () => ({ data: [pro("sub_old", 1, "pro_50", "cus_1", "canceled")], has_more: true }) },
    } as unknown as Stripe;
    await expect(reconcileUserPlan(user, { stripe: short })).rejects.toThrow();
    expect(db.writes).toEqual([]);
  });

  it("overlapping calls: one that read Stripe before a change and saves last still ends on Stripe's current plan", async () => {
    // This call's first list is from before the upgrade; by its check after
    // saving, Stripe holds the upgrade (which another call already saved).
    db.meta = { account_plan: "pro", billing_plan_id: "pro_150", stripe_subscription_id: "sub_new", stripe_customer_id: "cus_1" };
    let lists = 0;
    stripeState.subs = () => {
      lists += 1;
      return lists === 1
        ? [pro("sub_old", 1, "pro_50")]
        : [pro("sub_old", 1, "pro_50", "cus_1", "canceled"), pro("sub_new", 2, "pro_150")];
    };
    await reconcileUserPlan(user, { stripe: fakeStripe() });
    expect(db.writes.length).toBeGreaterThanOrEqual(1);
    expect(db.meta).toMatchObject({ billing_plan_id: "pro_150", stripe_subscription_id: "sub_new" });
  });

  it("gives up, rather than guessing, if the plan keeps changing", async () => {
    let lists = 0;
    stripeState.subs = () => [pro(`sub_${(lists += 1)}`, lists, lists % 2 ? "pro_50" : "pro_150")];
    await expect(reconcileUserPlan(user, { stripe: fakeStripe() })).rejects.toThrow(/kept changing/);
  });
});

describe("walkthruStripeStanding", () => {
  it("is unknown with no Stripe key, so no plan is taken back on a guess", async () => {
    expect(await walkthruStripeStanding(user, { email: "a@example.com", customerIds: [], env: {} })).toBe("unknown");
  });

  it("is unknown when Stripe can't be read", async () => {
    stripeState.failList = true;
    expect(await walkthruStripeStanding(user, { email: "a@example.com", customerIds: [], env: { STRIPE_SECRET_KEY: "k" } })).toBe("unknown");
  });

  it("is paid or none from the full list", async () => {
    stripeState.pageSize = 1;
    stripeState.subs = () => [pro("s1", 1, "pro_50", "cus_1", "canceled"), pro("s2", 2)];
    expect(await walkthruStripeStanding(user, { email: "a@example.com", customerIds: [], env: { STRIPE_SECRET_KEY: "k" } })).toBe("paid");
    stripeState.subs = () => [pro("s1", 1, "pro_50", "cus_1", "canceled")];
    expect(await walkthruStripeStanding(user, { email: "a@example.com", customerIds: [], env: { STRIPE_SECRET_KEY: "k" } })).toBe("none");
  });
});
