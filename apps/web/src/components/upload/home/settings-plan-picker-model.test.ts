import { describe, expect, it } from "vitest";
import { PRO_CLOUD_TIERS } from "@/lib/account-plan";
import {
  planPickerSubtitle,
  planPickerTitle,
  planTierCardState,
  planTierFeatures,
  proTierFeatures,
} from "./settings-plan-picker-model";

describe("settings plan picker model", () => {
  it("labels each picker view", () => {
    expect(planPickerTitle("tiers")).toBe("Tier list");
    expect(planPickerSubtitle("pro")).toBe(
      "Pick the monthly cloud transcription amount that fits your work.",
    );
    expect(planPickerTitle("enterprise")).toBe("Enterprise seats");
  });

  it("builds feature rows for visible plans", () => {
    expect(planTierFeatures("free")).toEqual([
      "Limits: 2 walks / 1 template",
      "Transcription: 60 cloud minutes/month",
      "Storage: 2 GB",
      "Create walkthroughs",
      "Floor plans and images",
      "Default node placement",
      "Photos, video, notes, audio",
      "Basic playback",
      "One template",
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

  it("builds Pro cloud tier feature rows", () => {
    expect(proTierFeatures(PRO_CLOUD_TIERS[2])).toEqual([
      "100 cloud transcription hours per month",
      "3 hour max per transcription",
      "Offline transcription pack included",
      "Summaries, talking points, action items, and next steps",
    ]);
  });
});
