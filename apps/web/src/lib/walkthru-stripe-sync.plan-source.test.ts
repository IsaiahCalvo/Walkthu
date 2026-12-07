import { beforeEach, expect, it, vi } from "vitest";
import { reconcileUserPlan } from "./walkthru-stripe-sync";

const userId = "user-1";
const customerId = "cus_1";
const subscriptionId = "sub_walkthru";
const suitePlan = {
  account_plan: "pro",
  billing_plan_id: "pro_50",
  plan_source: "kalvoe_suite",
};

let metadata: Record<string, unknown>;
let stripeStatus: string | null;

const updateUserById = vi.fn(async (_id: string, { app_metadata }: { app_metadata: Record<string, unknown> }) => {
  metadata = { ...metadata, ...app_metadata };
  return { error: null };
});

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { app_metadata: { ...metadata } } }, error: null }),
        updateUserById,
      },
    },
  }),
}));

vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    subscriptions: {
      list: async () => ({
        data: stripeStatus ? [{
          id: subscriptionId,
          status: stripeStatus,
          created: 1,
          customer: customerId,
          metadata: { supabase_user_id: userId, billing_plan_id: "pro_50" },
        }] : [],
        has_more: false,
      }),
    },
  }),
}));

beforeEach(() => {
  metadata = { ...suitePlan, stripe_customer_id: customerId };
  stripeStatus = null;
  updateUserById.mockClear();
});

it.each([null, "paused"])("keeps the Kal Voe grant with Walkthru Stripe status %s", async (status) => {
  stripeStatus = status;

  await expect(reconcileUserPlan(userId)).resolves.toMatchObject({ changed: false });
  expect(updateUserById).not.toHaveBeenCalled();
  expect(metadata).toMatchObject(suitePlan);
});

it("keeps the existing source when reconciliation writes the Free plan", async () => {
  metadata.plan_source = "manual";
  stripeStatus = "unpaid";

  await expect(reconcileUserPlan(userId)).resolves.toMatchObject({ changed: true });
  expect(updateUserById).toHaveBeenCalledTimes(1);
  expect(updateUserById.mock.calls[0]?.[1].app_metadata).not.toHaveProperty("plan_source");
  expect(metadata).toMatchObject({ account_plan: "free", plan_source: "manual" });
});

it("clears the suite source when the paid Walkthru plan already matches every other field", async () => {
  metadata.stripe_subscription_id = subscriptionId;
  stripeStatus = "active";

  await expect(reconcileUserPlan(userId)).resolves.toMatchObject({ changed: true });
  expect(updateUserById).toHaveBeenCalledTimes(1);
  expect(updateUserById).toHaveBeenCalledWith(userId, {
    app_metadata: expect.objectContaining({ plan_source: null }),
  });
});
