// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { AccountUsage } from "@/lib/account-usage";
import { PHONE_WEB_SHELL_GLOBAL } from "@walkthrough/shared";

const getUsage = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/account-actions", () => ({ getAccountUsageAction: getUsage, updateAccountSettingsAction: vi.fn() }));

import { AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { openSettings, settingRow, settingsUser } from "@/test/open-settings";
import { TemplateMainAction } from "../templates/template-navigation";
import { templateLimitWords } from "../templates/template-panel-model";
import { resetSuitePlanSyncForTests } from "./use-suite-plan-sync";

const FULL: AccountUsage = {
  plan: "free",
  documents: { used: 2, limit: 2 },
  templates: { used: 0, limit: 1 },
  storageBytes: { used: 1024 ** 3, limit: 2 * 1024 ** 3 },
};

let configured: boolean;
let trialUsed: boolean;
const fetchMock = vi.fn();
const checkouts = () =>
  fetchMock.mock.calls.filter(([url]) => url === "/api/billing/checkout").map(([, init]) => JSON.parse(init.body));

const mine = vi.hoisted(() => vi.fn());
vi.mock("@/lib/company", async (original) => ({ ...(await original<object>()), getMyCompany: mine }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));

const show = (accountPlan: AccountPlan = "free", billingPlanId: BillingPlanId = "free") =>
  openSettings("plan", { user: settingsUser({ accountPlan, billingPlanId }) });
/** As the phone app's own window. */
function inPhoneApp<T>(run: () => T): T {
  const shell = window as unknown as Record<string, unknown>;
  shell[PHONE_WEB_SHELL_GLOBAL] = { v: 1 };
  shell.ReactNativeWebView = { postMessage: () => {} };
  const done = () => {
    delete shell[PHONE_WEB_SHELL_GLOBAL];
    delete shell.ReactNativeWebView;
  };
  const out = run();
  if (out instanceof Promise) return out.finally(done) as T;
  done();
  return out;
}

beforeEach(() => {
  configured = true;
  trialUsed = false;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => ({
    json: async () =>
      url === "/api/billing/suite-sync" ? { ok: true, changed: false, configured, trialUsed } : { ok: false, reason: "Stopped here." },
  }));
  vi.stubGlobal("fetch", fetchMock);
  getUsage.mockReset().mockResolvedValue(FULL);
  mine.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  resetSuitePlanSyncForTests();
  vi.unstubAllGlobals();
});

const card = (plan: string) => document.querySelector(`[data-plan-card="${plan}"]`)!.textContent;

describe("Plan and billing: month, year and trial", () => {
  it("offers both periods and starts the trial for the one picked", async () => {
    show();
    const annual = await screen.findByRole("radio", { name: /Annual/ });
    expect(card("pro")).toContain("$12a month");
    fireEvent.click(screen.getByRole("button", { name: "Start 7-day trial" }));
    await screen.findByText("Stopped here.");
    await waitFor(() => expect((annual as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(annual);
    expect(card("pro")).toContain("$120a yearInstead of $144");
    fireEvent.click(screen.getByRole("button", { name: "Start annual trial" }));
    await waitFor(() => expect(checkouts()).toHaveLength(2));
    expect(checkouts()).toEqual([
      { billingPlanId: "pro_50", cycle: "monthly" },
      { billingPlanId: "pro_50", cycle: "yearly" },
    ]);
  });

  it("offers one Pro, and Enterprise by mail", async () => {
    show();
    await screen.findByRole("button", { name: "Start 7-day trial" });
    expect(screen.queryByRole("button", { name: /all Pro plans|Start Enterprise/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Contact sales" }).getAttribute("href")).toBe("mailto:support@kalvoe.com?subject=Kal%20Voe%20Enterprise");
  });

  it("promises neither a year nor a trial where this server can't sell them", async () => {
    configured = false;
    show();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByText(/trial/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeTruthy();
  });

  it("offers no second trial to someone who had one", async () => {
    trialUsed = true;
    show();
    fireEvent.click(await screen.findByRole("radio", { name: /Annual/ }));
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeTruthy();
    expect(screen.queryByText(/trial/i)).toBeNull();
  });

  it("says so when billing can't be reached", async () => {
    show();
    const start = await screen.findByRole("button", { name: "Start 7-day trial" });
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(start);
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Couldn’t open billing\. We can’t reach the server/);
    // A broken answer is ours, never "check your connection".
    fetchMock.mockResolvedValue(new Response("<html>", { status: 500 }));
    // The words show a moment before the button can be pressed again.
    await waitFor(() => expect((start as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(start);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/on our side, not yours/));
  });

  it("asks a paying account for no billing period", async () => {
    show("pro", "pro_50");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});

describe("Plan and billing: what you have", () => {
  const CASES: Array<[AccountPlan, BillingPlanId]> = [["free", "free"], ["pro", "pro_100"], ["enterprise", "enterprise"], ["developer", "developer"]];

  it.each(CASES)("says the plan first, marks its card and offers billing only to who pays: %s", async (plan, billing) => {
    show(plan, billing);
    await screen.findByText("Online storage");
    expect(settingRow("plan-current").querySelector(".kvset-state")!.textContent!.toLowerCase()).toBe(plan);
    // A developer's plan is no card.
    expect(document.querySelectorAll(".kvset-plan[data-current]")).toHaveLength(plan === "developer" ? 0 : 1);
    const pays = plan === "pro" || plan === "enterprise";
    expect(screen.queryByRole("button", { name: "Change or cancel" }) !== null).toBe(pays);
    expect(settingRow("plan-billing").textContent).toContain(pays ? "On our payment page" : "Nothing to pay");
    expect(screen.queryByText(/\bPro (?:50|75|100|150)\b/)).toBeNull();
  });

  it("says a company pays for your seat, and leaves its bill to it", async () => {
    mine.mockResolvedValue({ name: "Acme", my_seat_paid: true });
    show("enterprise", "enterprise");
    expect(await screen.findByText("Through Acme, which pays for your seat.")).toBeTruthy();
    expect(settingRow("plan-billing").textContent).toContain("With Acme");
    expect(screen.queryByRole("button", { name: "Change or cancel" })).toBeNull();
  });

  // The stores turn down an app that points at a purchase made outside it (KAL-882).
  it.each(CASES)("sells nothing in the phone app: %s", (plan, billing) => inPhoneApp(async () => {
    const { container } = show(plan, billing);
    render(<><TemplateMainAction onCreateClick={() => {}} /><AuthTrustFooter /><p>{templateLimitWords(1)}</p></>);
    await screen.findByText("Online storage");
    expect(settingRow("plan-current").textContent!.toLowerCase()).toContain(plan);
    expect(settingRow("plan-billing")).toBeNull();
    // It says what the plan has; a developer account has no list.
    expect(container.querySelectorAll(".kvset-plan__list li").length > 0).toBe(plan !== "developer");
    expect(screen.getByText("You\u2019ve reached the limit of 1 template on the Free plan.")).not.toBeNull();
    expect(document.body.textContent!.replaceAll("Plan and billing", "")).not.toMatch(/\$|upgrade|billing|pricing|checkout|per month|\/mo/i);
  }));
});

describe("Plan and billing: usage", () => {
  const usage = () => document.querySelector<HTMLElement>('[data-setting="plan-usage"]')!;

  it("shows what is used of what the plan allows, and what Pro adds", async () => {
    show();
    expect(within(usage()).getByRole("status", { name: "Loading usage…" })).toBeTruthy();
    expect((await screen.findByRole("progressbar", { name: "Online storage" })).getAttribute("aria-valuenow")).toBe("50");
    expect(usage().textContent).toContain("1 GB of 2 GB");
    expect(screen.getByText("You’ve used all your free documents")).toBeTruthy();
  });

  it("says when it can't load, and tries again", async () => {
    getUsage.mockResolvedValueOnce(null);
    show();
    expect((await within(usage()).findByRole("alert")).textContent).toContain("Could not load usage.");
    fireEvent.click(within(usage()).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Online storage")).toBeTruthy();
  });
});
