import { describe, expect, it } from "vitest";

import {
  canUseCloudTranscription,
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  PLAN_CONFIGS,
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
      50 * 60 * 60,
    );
    expect(maxCloudTranscriptionSecondsForBillingPlan("pro_50")).toBe(
      2 * 60 * 60,
    );
    expect(cloudTranscriptionLimitSecondsForBillingPlan("enterprise")).toBeNull();
    expect(maxCloudTranscriptionSecondsForBillingPlan("enterprise")).toBeNull();
    expect(cloudTranscriptionLimitSecondsForBillingPlan("developer")).toBeNull();
  });

  it("only enables dynamic AI usage billing for Enterprise", () => {
    expect(usesDynamicAiUsageBilling("free")).toBe(false);
    expect(usesDynamicAiUsageBilling("pro")).toBe(false);
    expect(usesDynamicAiUsageBilling("enterprise")).toBe(true);
    expect(usesDynamicAiUsageBilling("developer")).toBe(false);
  });
});
