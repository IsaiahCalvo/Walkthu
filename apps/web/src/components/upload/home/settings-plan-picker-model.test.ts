import { describe, expect, it } from "vitest";
import { planFeatures, planPrice } from "./settings-plan-picker-model";

describe("settings plan picker model", () => {
  it("names the same limits as the pricing page on every plan", () => {
    expect(planFeatures("free")).toEqual([
      "2 documents at a time",
      "1 template",
      "2 GB of storage",
      "60 minutes of transcription a month",
      "Photos, video, notes and audio",
      "Basic playback",
    ]);
    expect(planFeatures("pro")).toEqual([
      "Unlimited documents",
      "Unlimited templates and node styles",
      "50 GB of storage",
      "20 hours of transcription a month",
      "Transcript, summary and next steps",
      "Full playback and exports",
    ]);
    expect(planFeatures("enterprise")).toEqual([
      "Everything in Pro for every person",
      "100 GB of storage a person",
      "20 hours of transcription a month each",
      "Roles and permissions",
      "Audit logs",
      "Your branding, and priority support",
    ]);
  });

  it("names the prices kalvoe.com sells", () => {
    expect(planPrice("pro", null)).toMatchObject({ amount: "$12", per: "a month" });
    expect(planPrice("pro", { cycle: "yearly" })).toEqual({ amount: "$120", per: "a year", note: "Instead of $144" });
    expect(planPrice("enterprise", null)).toMatchObject({ amount: "$30", per: "a person, a month" });
  });
});
