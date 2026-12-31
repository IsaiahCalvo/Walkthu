// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { PHONE_WEB_SHELL_GLOBAL } from "@walkthrough/shared";
import { ManageAccountSection } from "./settings-manage-account-section";
import { TemplateMainAction } from "../templates/template-navigation";
import { AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { templateLimitWords } from "../templates/template-panel-model";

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
    "marks the current plan with neutral copy for $accountPlan accounts",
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

      // The current plan's card says so (Survey's mark); a developer's is no card.
      expect(screen.queryAllByText("Current plan")).toHaveLength(accountPlan === "developer" ? 0 : 1);
      expect(screen.queryByRole("button", { name: "Manage Billing & Payments" }) !== null)
        .toBe(accountPlan === "pro" || accountPlan === "enterprise");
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

  // The stores turn down an app that points at a purchase made outside it (KAL-882).
  it.each(ACCOUNT_CASES)("sells nothing in the phone app: $accountPlan", ({ accountPlan, billingPlanId }) => {
    const shell = window as unknown as Record<string, unknown>;
    shell[PHONE_WEB_SHELL_GLOBAL] = { v: 1 };
    shell.ReactNativeWebView = { postMessage: () => {} };
    try {
      const { container } = render(
        <>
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
          />
          <TemplateMainAction onCreateClick={() => {}} />
          <AuthTrustFooter />
          <p>{templateLimitWords(1)}</p>
        </>,
      );
      expect(screen.getByTestId("native-plan-status").textContent).toMatch(/^\w+ planCurrent plan/);
      // It says what the plan has; a developer account has no list.
      expect(screen.queryAllByRole("listitem").length > 0).toBe(accountPlan !== "developer");
      expect(screen.getByText("You\u2019ve reached the limit of 1 template on the Free plan.")).not.toBeNull();
      expect(container.textContent).not.toMatch(/\$|upgrade|billing|pricing|checkout|per month|\/mo/i);
    } finally {
      delete shell[PHONE_WEB_SHELL_GLOBAL];
      delete shell.ReactNativeWebView;
    }
  });
});
