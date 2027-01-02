// @vitest-environment jsdom
// The plans in Walkthru's iPhone app (KAL-1087): Survey's own page, over the
// phone's App Store and Kal Voe billing. Survey tests the page itself.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_WEB_SHELL_EVENT, PHONE_WEB_SHELL_GLOBAL } from "@walkthrough/shared";
import type { AccountPlan } from "@/lib/account-plan";

const invoke = vi.fn();
const company = vi.hoisted(() => vi.fn());
vi.mock("@/lib/company", async (original) => ({ ...(await original<object>()), getMyCompany: company }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/actions/account-actions", () => ({ getAccountUsageAction: vi.fn(async () => null) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ functions: { invoke }, auth: { refreshSession: vi.fn() } }) }));

import { usePhoneStore } from "@/lib/native-shell-store";
import { planLimitWords, plansPageHidden } from "@/lib/purchase-ui";
import { settingRow, settingsOn, settingsUser } from "@/test/open-settings";
import { suitePlanLine } from "./use-suite-plan-sync";

type Ask = { type: string; id: string; method: string; args: Record<string, unknown> };
const shell = window as unknown as Record<string, unknown>;
const PRICES: Record<string, number> = { "pro.monthly": 12, "pro.yearly": 120, "suite.monthly": 24, "suite.yearly": 240 };
let asked: Ask[] = [];
let held: unknown = null;
let outcome = "recorded";

function tell(detail: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent(PHONE_WEB_SHELL_EVENT, { detail: { v: 1, ...detail } }));
}

function enterPhone({ store = true, country = "USA", answers = {} as Record<string, unknown> } = {}) {
  shell[PHONE_WEB_SHELL_GLOBAL] = { v: 1, session: null, store };
  shell.ReactNativeWebView = {
    postMessage: (raw: string) => {
      const ask = JSON.parse(raw) as Ask;
      if (ask.type !== "store") return;
      asked.push(ask);
      const all: Record<string, unknown> = {
        info: {
          country,
          products: ((ask.args.ids as string[] | undefined) ?? []).map((id) => {
            const amount = PRICES[id.split(".").slice(3).join(".")];
            return { id, amount, currency: "USD", displayPrice: `$${amount}.00`, trialDays: 7 };
          }),
        },
        buy: { state: "bought", purchase: { id: "77", transaction: "signed", renewal: "too" } },
        current: { purchases: [] },
        ...answers,
      };
      const result = ask.method in all ? all[ask.method] : {};
      tell({ type: "store-result", id: ask.id, result: result instanceof Error ? null : result, failed: result instanceof Error ? result.message : null });
    },
  };
}

const settings = (accountPlan: AccountPlan = "free") =>
  settingsOn("plan", { user: settingsUser({ accountPlan, billingPlanId: accountPlan === "pro" ? "pro_50" : "free" }) });

beforeEach(() => {
  company.mockResolvedValue(null);
  asked = [];
  held = null;
  outcome = "recorded";
  invoke.mockReset().mockImplementation(async (name: string, { body }: { body: { action?: string } }) => {
    if (name === "suite-checkout") return { data: { url: "https://checkout.stripe.com/x" }, error: null };
    if (body.action === "record") {
      if (outcome === "recorded") held = { plan: "walkthru", source: "apple", status: "active", currentPeriodEnd: "2027-01-31T12:00:00Z", cancelAt: null };
      return { data: { outcomes: [outcome] }, error: null };
    }
    return { data: { accountId: "user-1", email: "owner@example.com", confirmed: true, siteButton: true, hadPlan: false, held }, error: null };
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, changed: false, url: "https://billing.stripe.com/x" }))));
});
afterEach(() => {
  cleanup();
  delete shell[PHONE_WEB_SHELL_GLOBAL];
  delete shell.ReactNativeWebView;
  vi.unstubAllGlobals();
});

describe("the plans in Walkthru's iPhone app", () => {
  it("sells Walkthru's own plans, our site first and Apple second, alike", async () => {
    enterPhone();
    render(settings());
    const site = await screen.findByRole("button", { name: "Subscribe on our website" });
    const apple = screen.getByRole("button", { name: "Subscribe with Apple" });
    expect(site.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(site.className).toBe(apple.className);
    expect(screen.getByRole("radio", { name: /^Walkthru Pro/ }).textContent).toContain("$12/month");
    expect(screen.queryByText(/Upgrade|Cards and invoices/)).toBeNull();

    fireEvent.click(site);
    await waitFor(() => expect(asked.at(-1)).toMatchObject({ method: "open", args: { url: "https://checkout.stripe.com/x" } }));
    expect(invoke).toHaveBeenCalledWith("suite-checkout", { body: { plan: "walkthru", cycle: "monthly", email: "owner@example.com", returnUrl: "https://kalvoe.com/buy/thanks" } });
  });

  it("turns a purchase with Apple into the plan", async () => {
    enterPhone();
    render(settings());
    fireEvent.click(await screen.findByRole("button", { name: "Subscribe with Apple" }));
    await screen.findByRole("button", { name: "Manage with Apple" });
    expect(asked.find((ask) => ask.method === "buy")?.args).toEqual({ id: "com.kalvoe.walkthrough.pro.monthly", account: "user-1" });
    expect(asked.some((ask) => ask.method === "finish")).toBe(true);
    // Walkthru reads its plan again.
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/billing/suite-sync", { method: "POST" }));
  });

  it("says the phone's own words when the App Store can't", async () => {
    enterPhone({ answers: { buy: new Error("This plan isn’t for sale in the App Store right now.") } });
    render(settings());
    fireEvent.click(await screen.findByRole("button", { name: "Subscribe with Apple" }));
    expect((await screen.findByText(/for sale in the App Store right now/)).closest("[role=alert]")?.textContent).toContain("This plan isn’t for sale in the App Store right now.");
  });

  it("says nothing of our website outside the United States", async () => {
    enterPhone({ country: "CAN" });
    const { container } = render(settings());
    await screen.findByRole("button", { name: "Subscribe with Apple" });
    expect(container.textContent).not.toMatch(/website/i);
  });

  it("sells nothing to someone who has Pro another way, or through a company", async () => {
    enterPhone();
    const { container, unmount } = render(settings("pro"));
    await waitFor(() => expect(asked.some((ask) => ask.method === "info")).toBe(true));
    await waitFor(() => expect(container.querySelector(".phone-plans")).toBeNull());
    expect(settingRow("plan-current").textContent).toMatch(/Pro$/);
    unmount();
    company.mockResolvedValue({ name: "Acme", my_seat_paid: true });
    render(settings("enterprise"));
    expect(await screen.findByText("Through Acme, which pays for your seat.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Subscribe/ })).toBeNull();
  });

  it("shows See plans and Upgrade only once the App Store has our plans", async () => {
    const Follow = () => { usePhoneStore(true); return null; };
    const limit = "Free accounts are limited to 2 documents. Upgrade to Pro for more.";
    enterPhone({ store: false });
    const { unmount } = render(<Follow />);
    expect(asked).toEqual([]);
    expect(plansPageHidden()).toBe(true);
    expect(planLimitWords(limit)).toBe("Free accounts are limited to 2 documents.");
    unmount();
    enterPhone();
    const second = render(<Follow />);
    await waitFor(() => expect(plansPageHidden()).toBe(false));
    expect(planLimitWords(limit)).toBe(limit);
    asked = [];
    tell({ type: "store-change" });
    await waitFor(() => expect(asked.map((ask) => ask.method)).toEqual(["current"]));
    second.unmount();
    expect(plansPageHidden()).toBe(true);
  });
});

describe("a plan Apple bills, on the web", () => {
  it("says who bills it and where to change it", () => {
    const plan = { plan: "walkthru", status: "active", currentPeriodEnd: "2027-01-31T12:00:00Z", cancelAt: null };
    expect(suitePlanLine(plan)).toBe("Renews January 31, 2027.");
    expect(suitePlanLine({ ...plan, source: "apple" })).toBe("Renews January 31, 2027. Apple bills it: change or cancel it on your iPhone, in Settings, your name, Subscriptions.");
    expect(suitePlanLine({ ...plan, source: "apple", status: "past_due" })).not.toMatch(/Cards and invoices/);
  });
});
