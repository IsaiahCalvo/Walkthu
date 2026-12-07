import { describe, expect, it } from "vitest";
import { PRO_CLOUD_TIERS, type BillingPlanId } from "@/lib/account-plan";
import {
  billingPlanDisplayLabel,
  CURRENT_PLAN_TRANSCRIPTION_COPY,
  PLAN_ORDER,
  planPickerSubtitle,
  planPickerTitle,
  planTierCardState,
  planTierFeatures,
  proTierDisplayName,
  proTierFeatures,
} from "./settings-plan-picker-model";

describe("settings plan picker model", () => {
  it("labels each picker view", () => {
    expect(planPickerTitle("tiers")).toBe("Tier list");
    expect(planPickerSubtitle("pro")).toBe(
      "Choose a Pro subscription. Transcription availability and usage limits depend on account configuration.",
    );
    expect(planPickerTitle("enterprise")).toBe("Enterprise seats");
  });

  it("uses exact neutral feature rows for every visible plan", () => {
    expect(planTierFeatures("free")).toEqual([
      "Limits: 2 active documents / 1 template",
      "Transcription: Cloud access depends on account; server-local when configured",
      "Storage: 2 GB",
      "Create documents",
      "Floor plans and images",
      "Default node placement",
      "Photos, video, notes, audio",
      "Basic playback",
      "One template",
    ]);
    expect(planTierFeatures("pro")).toEqual([
      "Limits: Unlimited personal",
      "Transcription: Cloud access depends on account; server-local when configured",
      "Storage: 100 GB",
      "Unlimited documents",
      "Templates + node styles",
      "Transcription access by account configuration",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ]);
    expect(planTierFeatures("enterprise")).toEqual([
      "Limits: Unlimited team",
      "Transcription: Cloud access depends on account; server-local when configured",
      "Storage: Scales with team",
      "Everything in Pro",
      "Team workspace",
      "Collaboration + roles",
      "Central projects",
      "Audit logs",
      "Branding + support",
    ]);
  });

  it("derives tier card state from the account plan", () => {
    expect(
      planTierCardState({
        accountPlan: "free",
        isDeveloper: false,
        plan: "pro",
      }),
    ).toEqual({
      current: false,
      recommended: true,
      canUpgrade: true,
      dimmed: false,
    });

    expect(
      planTierCardState({
        accountPlan: "developer",
        isDeveloper: true,
        plan: "enterprise",
      }),
    ).toEqual({
      current: false,
      recommended: false,
      canUpgrade: false,
      dimmed: true,
    });
  });

  it("uses the same exact neutral transcription copy for every Pro tier", () => {
    for (const tier of PRO_CLOUD_TIERS) {
      expect(proTierFeatures(tier)).toEqual([
        "Cloud transcription availability depends on account configuration",
        "Server-local processing is available only when configured",
        "Transcripts and summaries",
        "Talking points, action items, and next steps",
      ]);
    }
  });

  it("uses neutral display labels for every billing tier", () => {
    expect(PRO_CLOUD_TIERS.map(proTierDisplayName)).toEqual([
      "Pro",
      "Pro",
      "Pro",
      "Pro",
    ]);
    expect(
      (
        [
          "free",
          "pro_50",
          "pro_75",
          "pro_100",
          "pro_150",
          "enterprise",
          "developer",
        ] satisfies BillingPlanId[]
      ).map(billingPlanDisplayLabel),
    ).toEqual([
      "Free",
      "Pro",
      "Pro",
      "Pro",
      "Pro",
      "Enterprise",
      "Developer",
    ]);
  });

  it("keeps current-plan copy neutral across account types", () => {
    expect(CURRENT_PLAN_TRANSCRIPTION_COPY).toBe(
      "Cloud transcription availability and usage limits depend on account configuration. Server-local processing is available only when configured.",
    );
  });

  it("does not expose retired transcription entitlements", () => {
    const visibleCopy = [
      ...PLAN_ORDER.flatMap(planTierFeatures),
      ...PRO_CLOUD_TIERS.flatMap(proTierFeatures),
      ...PRO_CLOUD_TIERS.map(proTierDisplayName),
      planPickerSubtitle("pro"),
      CURRENT_PLAN_TRANSCRIPTION_COPY,
    ].join("\n");

    expect(visibleCopy).not.toMatch(
      /\b(?:50|60|75|100|150)\s+(?:cloud\s+)?(?:transcription\s+)?(?:minutes?|hours?)\b/i,
    );
    expect(visibleCopy).not.toMatch(/cloud\s*\+\s*offline/i);
    expect(visibleCopy).not.toMatch(/offline transcription pack included/i);
    expect(visibleCopy).not.toMatch(/\bPro (?:50|75|100|150)\b/);
  });
});
