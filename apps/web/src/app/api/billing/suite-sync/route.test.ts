import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  reads: [] as Record<string, unknown>[],
  written: null as Record<string, unknown> | null,
  apps: [] as string[],
}));

vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "user-1", email: "a@example.com", isGuest: false }),
}));

vi.mock("@/lib/kalvoe-suite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kalvoe-suite")>();
  return {
    ...actual,
    suiteKeyConfigured: () => true,
    fetchSuiteStatus: async () => ({ apps: state.apps, plans: [] }),
  };
});

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: {
              id,
              email: "a@example.com",
              email_confirmed_at: "2026-12-01T00:00:00Z",
              app_metadata: state.reads.length > 1 ? state.reads.shift() : state.reads[0],
            },
          },
          error: null,
        }),
        updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => {
          state.written = attrs.app_metadata;
          return { error: null };
        },
      },
    },
  }),
}));

import { POST } from "./route";

const suiteGrant = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: "kalvoe_suite" };

beforeEach(() => {
  state.written = null;
  state.apps = [];
});

it("decides from a fresh read, so a Walkthru plan saved during the Kal Voe call is kept (#545)", async () => {
  // First read: the suite grant. Second read, after the Kal Voe call: a
  // webhook has saved Pro 100 bought on Walkthru's own Stripe.
  state.reads = [suiteGrant, { account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1", plan_source: null }];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: false });
  expect(state.written).toBeNull();
});

it("still takes back the suite grant when the suite plan has ended", async () => {
  state.reads = [suiteGrant, suiteGrant];
  const response = await POST();
  expect(await response.json()).toMatchObject({ ok: true, changed: true, plan: "revoke" });
  expect(state.written).toMatchObject({ account_plan: "free", billing_plan_id: "free", plan_source: null });
});
