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
    expect(planPickerTitle("tiers")).toBe("Plans");
    expect(planPickerSubtitle("pro")).toBe(
      "Each Pro plan has everything in Pro. They differ in how much audio is turned into text.",
    );
    expect(planPickerTitle("enterprise")).toBe("Enterprise seats");
  });

  it("names the same limits as the pricing page on every plan", () => {
    expect(planTierFeatures("free")).toEqual([
      "Limits: 2 active documents / 1 template",
      "Transcription: 60 minutes a month",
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
      "Transcription: 50 hours a month",
      "Storage: 100 GB",
      "Unlimited documents",
      "Templates + node styles",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ]);
    expect(planTierFeatures("enterprise")).toEqual([
      "Limits: Unlimited team",
      "Transcription: Billed by use",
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

  it("tells the Pro plans apart by the hours each one buys", () => {
    expect(PRO_CLOUD_TIERS.map((tier) => proTierFeatures(tier).slice(0, 2))).toEqual([
      ["50 hours of cloud transcription a month", "Recordings up to 2 hours each"],
      ["75 hours of cloud transcription a month", "Recordings up to 2.5 hours each"],
      ["100 hours of cloud transcription a month", "Recordings up to 3 hours each"],
      ["150 hours of cloud transcription a month", "Recordings up to 3 hours each"],
    ]);
  });
});
