// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import {
  billingPlanDisplayLabel,
  CURRENT_PLAN_TRANSCRIPTION_COPY,
} from "./settings-plan-picker-model";
import { ManageAccountSection } from "./settings-manage-account-section";

vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(),
}));

vi.mock("@stripe/react-stripe-js", () => ({
  EmbeddedCheckout: () => <div>Checkout</div>,
  EmbeddedCheckoutProvider: ({ children }: { children: ReactNode }) => children,
}));

const ACCOUNT_CASES: Array<{
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
}> = [
  { accountPlan: "free", billingPlanId: "free" },
  { accountPlan: "pro", billingPlanId: "pro_100" },
  { accountPlan: "enterprise", billingPlanId: "enterprise" },
  { accountPlan: "developer", billingPlanId: "developer" },
];

describe("ManageAccountSection", () => {
  afterEach(() => {
    cleanup();
  });

  it.each(ACCOUNT_CASES)(
    "uses exact neutral current-plan copy for $accountPlan accounts",
    ({ accountPlan, billingPlanId }) => {
      render(
        <ManageAccountSection
          user={{
            id: "user-1",
            email: "owner@example.com",
            verifiedDeletionEmail: "owner@example.com",
            displayName: "Owner",
            preferences: DEFAULT_USER_PREFERENCES,
            accountPlan,
            billingPlanId,
          }}
          workspace={null}
        />,
      );

      const currentPlanSection = screen
        .getByRole("heading", { name: "Current plan" })
        .closest("section");

      expect(currentPlanSection).not.toBeNull();
      expect(
        within(currentPlanSection as HTMLElement).getByText(
          billingPlanDisplayLabel(billingPlanId),
        ),
      ).toBeTruthy();
      expect(screen.getByText(CURRENT_PLAN_TRANSCRIPTION_COPY)).toBeTruthy();
      expect(
        screen.queryByText(/60 cloud transcription minutes per month/i),
      ).toBeNull();
      expect(
        screen.queryByText(/cloud transcription is available for this account/i),
      ).toBeNull();
      expect(screen.queryByText(/cloud\s*\+\s*offline/i)).toBeNull();
      expect(screen.queryByText(/offline transcription pack included/i)).toBeNull();
      expect(screen.queryByText(/\bPro (?:50|75|100|150)\b/)).toBeNull();
    },
  );
});
