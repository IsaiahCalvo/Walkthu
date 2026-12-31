// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { AccountUsage } from "@/lib/account-usage";
import { PHONE_WEB_SHELL_GLOBAL } from "@walkthrough/shared";

const getUsage = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/account-actions", () => ({ getAccountUsageAction: getUsage }));

import { ManageAccountSection } from "./settings-manage-account-section";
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

function show(accountPlan: AccountPlan = "free", billingPlanId: BillingPlanId = "free") {
  return render(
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
});
afterEach(() => {
  cleanup();
  resetSuitePlanSyncForTests();
  vi.unstubAllGlobals();
});

describe("Subscription: month, year and trial", () => {
  it("offers both periods and starts the trial for the one picked", async () => {
    show();
    const annual = await screen.findByRole("radio", { name: /Annual/ });
    expect(screen.getByText("$12")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start 7-day trial" }));
    await screen.findByText("Stopped here.");
    await waitFor(() => expect((annual as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(annual);
    expect(screen.getByText("$120")).toBeTruthy();
    expect(screen.getByText("$144").tagName).toBe("S");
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
    expect(screen.getByRole("link", { name: "Contact sales" })).toBeTruthy();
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

describe("Subscription: Usage", () => {
  const openUsage = () => fireEvent.click(screen.getByRole("button", { name: "Usage" }));

  it("shows what is used of what the plan allows, and what Pro adds", async () => {
    show();
    openUsage();
    expect(screen.getByRole("button", { name: "Usage" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Loading usage…");
    expect((await screen.findByRole("progressbar", { name: "Storage" })).getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("1 GB of 2 GB")).toBeTruthy();
    expect(screen.getByText("You’ve used all your free documents")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /trial|Upgrade/ })).toBeNull();
  });

  it("says when it can't load, and tries again", async () => {
    getUsage.mockResolvedValueOnce(null);
    show();
    openUsage();
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load usage.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("progressbar", { name: "Storage" })).toBeTruthy();
  });

  it("sells nothing in the phone app", async () => {
    const shell = window as unknown as Record<string, unknown>;
    shell[PHONE_WEB_SHELL_GLOBAL] = { v: 1 };
    shell.ReactNativeWebView = { postMessage: () => {} };
    try {
      const { container } = show();
      openUsage();
      await screen.findByRole("progressbar", { name: "Storage" });
      expect(container.textContent).not.toMatch(/\$|upgrade|billing|pricing|checkout|Pro\b/i);
    } finally {
      delete shell[PHONE_WEB_SHELL_GLOBAL];
      delete shell.ReactNativeWebView;
    }
  });
});
