import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchSuiteStatus,
  KALVOE_SUITE_SOURCE,
  startSuiteCheckout,
  suitePlanPatch,
} from "./kalvoe-suite";

const none = { apps: [], plans: [] };
const walkthru = { apps: ["walkthru"], plans: [] };

describe("suitePlanPatch", () => {
  it("turns Pro 50 on for a free account whose email holds Walkthru", () => {
    expect(suitePlanPatch({}, walkthru)).toMatchObject({
      kind: "grant",
      patch: { account_plan: "pro", billing_plan_id: "pro_50", plan_source: KALVOE_SUITE_SOURCE },
    });
    expect(suitePlanPatch({ account_plan: "free" }, walkthru).kind).toBe("grant");
  });

  it("gives the Suite its own plan, and follows a move between the two", () => {
    const suite = {
      apps: ["survey", "walkthru", "plot"],
      plans: [{ plan: "suite", status: "active", currentPeriodEnd: null, cancelAt: null }],
    };
    const pro = { account_plan: "pro", billing_plan_id: "pro_50", plan_source: KALVOE_SUITE_SOURCE };
    const onSuite = { ...pro, billing_plan_id: "pro_suite" };
    expect(suitePlanPatch({}, suite)).toMatchObject({ kind: "grant", patch: onSuite });
    expect(suitePlanPatch(pro, suite)).toMatchObject({ kind: "grant", patch: onSuite });
    expect(suitePlanPatch(onSuite, suite).kind).toBe("none");
    expect(suitePlanPatch(onSuite, walkthru)).toMatchObject({ kind: "grant", patch: pro });
    expect(suitePlanPatch(onSuite, none).kind).toBe("revoke");
    // Paid on Walkthru's own Stripe: never touched.
    expect(suitePlanPatch({ ...pro, stripe_subscription_id: "sub_1" }, suite).kind).toBe("none");
  });

  it("leaves a plan bought in Walkthru itself alone", () => {
    expect(suitePlanPatch({ account_plan: "pro", billing_plan_id: "pro_100" }, walkthru).kind).toBe("none");
    expect(suitePlanPatch({ account_plan: "pro", billing_plan_id: "pro_100" }, none).kind).toBe("none");
    expect(suitePlanPatch({ account_plan: "enterprise" }, none).kind).toBe("none");
  });

  it("takes Pro away only when it came from the suite and the suite plan ended", () => {
    expect(
      suitePlanPatch({ account_plan: "pro", billing_plan_id: "pro_50", plan_source: KALVOE_SUITE_SOURCE }, none),
    ).toMatchObject({ kind: "revoke", patch: { account_plan: "free", billing_plan_id: "free", plan_source: null } });
    expect(
      suitePlanPatch({ account_plan: "pro", plan_source: KALVOE_SUITE_SOURCE }, walkthru).kind,
    ).toBe("none");
  });

  it("keeps a plan bought on Walkthru's own Stripe after a suite plan, even with a stale suite mark (#543)", () => {
    const stale = { plan_source: KALVOE_SUITE_SOURCE };
    expect(suitePlanPatch({ ...stale, account_plan: "pro", billing_plan_id: "pro_100", stripe_subscription_id: "sub_1" }, none).kind).toBe("none");
    expect(suitePlanPatch({ ...stale, account_plan: "pro", billing_plan_id: "pro_150" }, none).kind).toBe("none");
    expect(suitePlanPatch({ ...stale, account_plan: "enterprise", billing_plan_id: "enterprise" }, none).kind).toBe("none");
    expect(suitePlanPatch({ ...stale, account_plan: "pro", billing_plan_id: "pro_50", stripe_subscription_id: "sub_1" }, none).kind).toBe("none");
  });

  it("does nothing for a free account with no suite plan", () => {
    expect(suitePlanPatch({}, { apps: ["survey"], plans: [] }).kind).toBe("none");
  });
});

describe("suite calls", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the shared key and reads the apps", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ apps: ["survey", "walkthru"], plans: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const status = await fetchSuiteStatus("a@example.com", { KALVOE_SUITE_KEY: "k", KALVOE_SUITE_API_URL: "https://api.test/" });
    expect(status.apps).toEqual(["survey", "walkthru"]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.test/suite-entitlement");
    expect((init.headers as Record<string, string>)["x-kalvoe-suite-key"]).toBe("k");
  });

  it("refuses to ask without the key", async () => {
    await expect(fetchSuiteStatus("a@example.com", {})).rejects.toThrow(/KALVOE_SUITE_KEY/);
  });

  it("starts a Walkthru checkout tied to the email", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: "https://checkout.stripe.com/x" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const url = await startSuiteCheckout(
      { email: "a@example.com", returnUrl: "https://walkthru.tools/?section=settings" },
      { KALVOE_SUITE_API_URL: "https://api.test" },
    );
    expect(url).toBe("https://checkout.stripe.com/x");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ plan: "walkthru", email: "a@example.com", cycle: "monthly" });
  });
});
