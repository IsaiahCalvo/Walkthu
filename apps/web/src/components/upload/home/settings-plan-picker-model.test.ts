import { describe, expect, it } from "vitest";
import {
  planTierCardState,
  planTierFeatures,
  planTierPrice,
} from "./settings-plan-picker-model";

describe("settings plan picker model", () => {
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
      "Transcription: 20 hours a month",
      "Storage: 50 GB",
      "Unlimited documents",
      "Templates + node styles",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ]);
    expect(planTierFeatures("enterprise")).toEqual([
      "Limits: Unlimited team",
      "Transcription: 20 hours a month each",
      "Storage: 100 GB a person",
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

  it("names the prices kalvoe.com sells", () => {
    expect(planTierPrice("pro")).toEqual({ amount: "$12", period: "/month" });
    expect(planTierPrice("pro", { cycle: "yearly" })).toMatchObject({ amount: "$120", period: "/year" });
    expect(planTierPrice("enterprise")).toEqual({
      amount: "$30",
      period: "/person/mo",
      note: "Or $25 a month, paid yearly. At least 3 people.",
    });
  });
});
