import { describe, expect, it } from "vitest";

import {
  enterpriseSeatQuantityFromSubscription,
  stripeStatusToOrganizationBillingStatus,
} from "./enterprise-billing";

describe("enterprise billing helpers", () => {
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
