import { describe, expect, it } from "vitest";

import {
  buildEnterpriseCheckoutMetadata,
  enterpriseSeatQuantityFromSubscription,
  stripeStatusToOrganizationBillingStatus,
} from "./enterprise-billing";

describe("enterprise billing helpers", () => {
  it("puts the organization id in checkout metadata", () => {
    expect(
      buildEnterpriseCheckoutMetadata({
        userId: "user-1",
        organizationId: "org-1",
        minimumSeats: 3,
      }),
    ).toEqual({
      supabase_user_id: "user-1",
      organization_id: "org-1",
      account_plan: "enterprise",
      billing_plan_id: "enterprise",
      minimum_seats: "3",
      cloud_transcription_minutes: "unlimited",
      max_transcription_minutes: "unlimited",
    });
  });

  it("maps Stripe subscription state into organization billing state", () => {
    expect(stripeStatusToOrganizationBillingStatus("active")).toBe("active");
    expect(stripeStatusToOrganizationBillingStatus("trialing")).toBe("active");
    expect(stripeStatusToOrganizationBillingStatus("past_due")).toBe("past_due");
    expect(stripeStatusToOrganizationBillingStatus("canceled")).toBe("cancelled");
    expect(stripeStatusToOrganizationBillingStatus("unpaid")).toBe("cancelled");
  });

  it("keeps Enterprise seats at or above the minimum", () => {
    expect(
      enterpriseSeatQuantityFromSubscription({
        items: { data: [{ quantity: 1 }, { quantity: undefined }] },
      }),
    ).toBe(3);
    expect(
      enterpriseSeatQuantityFromSubscription({
        items: { data: [{ quantity: 8 }] },
      }),
    ).toBe(8);
  });
});
