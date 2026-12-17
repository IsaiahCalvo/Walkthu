// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRO_CLOUD_TIERS } from "@/lib/account-plan";
import {
  EnterpriseCheckoutPanel,
  PlanPickerSection,
  PlanTierCards,
  ProTierCard,
  ProTierCards,
  planTierCardDetails,
} from "./settings-plan-picker";

describe("settings plan picker components", () => {
  afterEach(() => {
    cleanup();
  });

  it("maps plan tier details into stable card copy", () => {
    expect(planTierCardDetails("enterprise")).toEqual({
      featureLimit: "Unlimited team",
      transcription:
        "Cloud access depends on account; server-local when configured",
      storage: "Scales with team",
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

  it("routes plan tier selections through the provided view callback", () => {
    const onChoosePlan = vi.fn();
    render(
      <PlanTierCards
        accountPlan="free"
        isDeveloper={false}
        pending={false}
        onChoosePlan={onChoosePlan}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));

    expect(screen.getByText("Recommended")).toBeTruthy();
    expect(onChoosePlan).toHaveBeenCalledWith("pro");
  });

  it("keeps Tier list spacing without adding a second divider", () => {
    render(
      <PlanPickerSection
        view="tiers"
        accountPlan="free"
        billingPlanId="free"
        pending={false}
        companyName=""
        hasWorkspace={false}
        onViewChange={vi.fn()}
        onCompanyNameChange={vi.fn()}
        onSelectProTier={vi.fn()}
        onStartEnterprise={vi.fn()}
      />,
    );

    const section = screen.getByRole("heading", { name: "Tier list" }).closest(
      "section",
    );

    expect(section?.classList.contains("border-t")).toBe(false);
    // Survey's .account-section: 14px under it, a line only between sections.
    expect(section?.classList.contains("pb-[14px]")).toBe(true);
  });

  it("passes the selected Pro billing tier back to the owner", () => {
    const onSelectTier = vi.fn();
    const tier = PRO_CLOUD_TIERS[2];
    render(
      <ProTierCard
        tier={tier}
        current={false}
        pending={false}
        isDeveloper={false}
        onSelectTier={onSelectTier}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Select" }));

    expect(
      screen.getByText(
        "Cloud transcription availability depends on account configuration",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Server-local processing is available only when configured",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(/cloud transcription hours per month/i),
    ).toBeNull();
    expect(screen.queryByText(/offline transcription pack included/i)).toBeNull();
    expect(screen.getByRole("heading", { name: "Pro", level: 3 })).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Pro 100", level: 3 }),
    ).toBeNull();
    expect(onSelectTier).toHaveBeenCalledWith("pro_100");
  });

  it("renders every Pro tier with a neutral heading", () => {
    render(
      <ProTierCards
        billingPlanId="free"
        pending={false}
        isDeveloper={false}
        onSelectTier={vi.fn()}
      />,
    );

    expect(
      screen.getAllByRole("heading", { name: "Pro", level: 3 }),
    ).toHaveLength(PRO_CLOUD_TIERS.length);
    for (const tier of PRO_CLOUD_TIERS) {
      expect(
        screen.queryByRole("heading", { name: tier.name, level: 3 }),
      ).toBeNull();
    }
  });

  it("keeps enterprise checkout disabled until a company name is present", () => {
    const onCompanyNameChange = vi.fn();
    const onStartEnterprise = vi.fn();
    const { rerender } = render(
      <EnterpriseCheckoutPanel
        companyName=""
        hasWorkspace={false}
        pending={false}
        isDeveloper={false}
        onCompanyNameChange={onCompanyNameChange}
        onStartEnterprise={onStartEnterprise}
      />,
    );

    const startButton = screen.getByRole("button", {
      name: "Start Enterprise",
    }) as HTMLButtonElement;
    expect(startButton.disabled).toBe(true);

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Calvo Electric" },
    });
    expect(onCompanyNameChange).toHaveBeenCalledWith("Calvo Electric");

    rerender(
      <EnterpriseCheckoutPanel
        companyName="Calvo Electric"
        hasWorkspace={false}
        pending={false}
        isDeveloper={false}
        onCompanyNameChange={onCompanyNameChange}
        onStartEnterprise={onStartEnterprise}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Start Enterprise" }));

    expect(onStartEnterprise).toHaveBeenCalledTimes(1);
  });
});
