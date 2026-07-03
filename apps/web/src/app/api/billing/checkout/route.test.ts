import { describe, expect, it, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

const requireUserMock = vi.fn();
const createSessionMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireUser: () => requireUserMock(),
}));

vi.mock("@/lib/stripe-server", () => ({
  getStripe: () => ({
    checkout: { sessions: { create: (...args: unknown[]) => createSessionMock(...args) } },
  }),
  getAppUrl: () => "https://app.example",
  getStripePriceIdForBillingPlan: () => "price_pro",
  getStripeEnterprisePriceId: () => "price_ent",
  getStripeEnterpriseClaudeUsagePriceId: () => "price_ent_usage",
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({})),
}));

vi.mock("@/lib/organizations", () => ({
  createPendingEnterpriseOrganization: vi.fn(),
}));

import { POST } from "./route";

function makeRequest(ip = "203.0.113.9") {
  return new Request("https://app.example/api/billing/checkout", {
    method: "POST",
    headers: { "x-real-ip": ip, "content-type": "application/json" },
    body: JSON.stringify({ plan: "pro", billingPlanId: "pro_50" }),
  });
}

describe("billing checkout rate limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    requireUserMock.mockResolvedValue({ id: "user-1", email: "u@example.com" });
    createSessionMock.mockResolvedValue({ url: "https://stripe.example/session" });
  });

  it("returns the checkout url under the cap", async () => {
    const response = await POST(makeRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      url: "https://stripe.example/session",
    });
  });

  it("returns 429 with Retry-After on the 6th checkout within a minute", async () => {
    let last: Response | null = null;
    // billing-checkout cap is 5/min per user; the 6th trips it.
    for (let i = 0; i < 6; i += 1) {
      last = await POST(makeRequest());
    }

    expect(last?.status).toBe(429);
    const retryAfter = last?.headers.get("Retry-After");
    expect(retryAfter).not.toBeNull();
    expect(Number(retryAfter)).toBeGreaterThan(0);
    await expect(last?.json()).resolves.toMatchObject({ ok: false });
    // Stripe was only hit for the 5 allowed calls, never the rejected 6th.
    expect(createSessionMock).toHaveBeenCalledTimes(5);
  });
});
