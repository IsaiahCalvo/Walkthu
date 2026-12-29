import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  startSuiteCheckout: vi.fn(),
  suiteKeyConfigured: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/stripe-server", () => ({ getAppUrl: () => "https://walkthru.test" }));
vi.mock("@/lib/kalvoe-suite", () => ({
  startSuiteCheckout: mocks.startSuiteCheckout,
  suiteKeyConfigured: mocks.suiteKeyConfigured,
}));

import { POST } from "./route";

const buy = (body: unknown) =>
  POST(new Request("https://walkthru.test/api/billing/checkout", { method: "POST", body: JSON.stringify(body) }));

describe("buying a plan (KAL-1047)", () => {
  beforeEach(() => {
    mocks.requireUser.mockReset().mockResolvedValue({ id: "user-1", email: "a@example.com" });
    mocks.startSuiteCheckout.mockReset().mockResolvedValue("https://checkout.test/1");
    mocks.suiteKeyConfigured.mockReset().mockReturnValue(true);
  });

  it("sells Walkthru Pro by the month or the year at kalvoe.com's price", async () => {
    const response = await buy({ billingPlanId: "pro_50", cycle: "yearly" });
    expect(await response.json()).toEqual({ ok: true, url: "https://checkout.test/1" });
    expect(mocks.startSuiteCheckout).toHaveBeenCalledWith({
      email: "a@example.com", cycle: "yearly", returnUrl: "https://walkthru.test/?section=settings&tab=subscription",
    });
  });

  it.each([{ billingPlanId: "enterprise" }, { plan: "enterprise" }, { billingPlanId: "pro_75" }, { billingPlanId: "pro_150" }])(
    "sells nothing at an old price: %o",
    async (body) => {
      const response = await buy(body);
      expect(response.status).toBe(400);
      expect((await response.json()).reason).toContain("support@kalvoe.com");
      expect(mocks.startSuiteCheckout).not.toHaveBeenCalled();
    },
  );

  it("takes no money where the plan could not be turned on", async () => {
    mocks.suiteKeyConfigured.mockReturnValue(false);
    expect((await buy({ billingPlanId: "pro_50" })).status).toBe(503);
    expect(mocks.startSuiteCheckout).not.toHaveBeenCalled();
  });
});
