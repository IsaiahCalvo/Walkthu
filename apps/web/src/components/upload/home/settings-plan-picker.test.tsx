// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PlanPickerSection,
  PlanTierCards,
  planTierCardDetails,
} from "./settings-plan-picker";

describe("settings plan picker components", () => {
  afterEach(() => {
    cleanup();
  });

  it("maps plan tier details into stable card copy", () => {
    expect(planTierCardDetails("enterprise")).toEqual({
      featureLimit: "Unlimited team",
      transcription: "20 hours a month each",
      storage: "100 GB a person",
      features: [
        "Everything in Pro",
        "Team workspace",
        "Collaboration + roles",
        "Central projects",
        "Audit logs",
        "Branding + support",
      ],
    });
  });

  it("sells Pro here and Enterprise by mail", () => {
    const onUpgrade = vi.fn();
    render(
      <PlanTierCards
        accountPlan="free"
        isDeveloper={false}
        pending={false}
        onUpgrade={onUpgrade}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));

    expect(screen.getByText("Recommended")).toBeTruthy();
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Contact sales" }).getAttribute("href")).toBe(
      "mailto:support@kalvoe.com?subject=Kal%20Voe%20Enterprise",
    );
  });

  it("keeps the plan list's spacing without adding a second divider", () => {
    render(
      <PlanPickerSection
        accountPlan="free"
        pending={false}
        onUpgrade={vi.fn()}
      />,
    );

    const section = screen.getByRole("heading", { name: "Plans" }).closest(
      "section",
    );

    expect(section?.classList.contains("border-t")).toBe(false);
    // Survey's .account-section: 14px under it, a line only between sections.
    expect(section?.classList.contains("pb-[14px]")).toBe(true);
  });
});
