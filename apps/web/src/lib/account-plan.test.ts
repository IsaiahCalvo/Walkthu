import { describe, expect, it } from "vitest";

import {
  accountPlanFromMetadata,
  billingPlanIdFromMetadata,
  canUseCloudTranscription,
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  PLAN_CONFIGS,
  storageGbFor,
  usesDynamicAiUsageBilling,
} from "./account-plan";

describe("cloud transcription plan limits", () => {
  it("allows Free accounts to use cloud transcription with a monthly minute limit", () => {
    expect(canUseCloudTranscription("free")).toBe(true);
    expect(PLAN_CONFIGS.free.cloudTranscriptionMinutes).toBe(60);
    expect(cloudTranscriptionLimitSecondsForBillingPlan("free")).toBe(60 * 60);
    expect(maxCloudTranscriptionSecondsForBillingPlan("free")).toBe(30 * 60);
    expect(includedCloudTranscriptionCountForBillingPlan("free")).toBeNull();
  });

  it("keeps paid and internal plans above the Free allowance", () => {
    expect(cloudTranscriptionLimitSecondsForBillingPlan("pro_50")).toBe(
      20 * 60 * 60,
    );
    expect(maxCloudTranscriptionSecondsForBillingPlan("pro_50")).toBe(
      2 * 60 * 60,
    );
    expect(cloudTranscriptionLimitSecondsForBillingPlan("pro_suite")).toBe(20 * 60 * 60);
    expect(cloudTranscriptionLimitSecondsForBillingPlan("enterprise")).toBe(20 * 60 * 60);
    expect(maxCloudTranscriptionSecondsForBillingPlan("enterprise")).toBe(3 * 60 * 60);
    expect(cloudTranscriptionLimitSecondsForBillingPlan("developer")).toBeNull();
  });

  it("bills no plan by use", () => {
    for (const plan of ["free", "pro", "enterprise", "developer"] as const) {
      expect(usesDynamicAiUsageBilling(plan)).toBe(false);
    }
  });

  it("gives each plan the storage the pricing page names", () => {
    expect(storageGbFor("free")).toBe(2);
    expect(storageGbFor("pro", "pro_50")).toBe(50);
    expect(storageGbFor("pro", "pro_suite")).toBe(100);
    expect(storageGbFor("enterprise", "enterprise")).toBe(100);
    // A Company page that isn't paid for keeps the Free limit, whoever adds to it.
    expect(storageGbFor("free", "pro_suite")).toBe(2);
    expect(storageGbFor("developer", "developer")).toBeNull();
  });
});

describe("account plan metadata trust boundary", () => {
  it("ignores user-controlled metadata when resolving paid plans", () => {
    const userMeta = {
      account_plan: "developer",
      billing_plan_id: "developer",
    };

    expect(accountPlanFromMetadata(userMeta, "user@example.com", {})).toBe(
      "free",
    );
    expect(billingPlanIdFromMetadata(userMeta, "user@example.com", {})).toBe(
      "free",
    );
  });

  it("accepts server-controlled app metadata for paid plans", () => {
    const appMeta = {
      account_plan: "enterprise",
      billing_plan_id: "enterprise",
    };

    expect(
      accountPlanFromMetadata({}, "user@example.com", {}, appMeta),
    ).toBe("enterprise");
    expect(
      billingPlanIdFromMetadata({}, "user@example.com", {}, appMeta),
    ).toBe("enterprise");
  });
});
