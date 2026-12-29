// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: { refreshSession: vi.fn(async () => ({})) } }),
}));

import {
  resetSuitePlanSyncForTests,
  runSuitePlanSync,
  suitePlanLine,
  useSuitePlanSync,
} from "./use-suite-plan-sync";
import { useCheckoutReturn } from "./use-checkout-return";

function jsonResponse(body: unknown) {
  return { json: async () => body } as Response;
}

afterEach(() => {
  resetSuitePlanSyncForTests();
  vi.unstubAllGlobals();
});

describe("suitePlanLine", () => {
  const end = "2027-01-05T17:00:00Z";
  it("says when a trial turns into a charge, and what canceling did", () => {
    const trial = { status: "trialing", currentPeriodEnd: end, cancelAt: null };
    expect(suitePlanLine(trial)).toBe("Pro trial. You won't be charged if you cancel before January 5, 2027.");
    expect(suitePlanLine({ ...trial, cancelAt: end })).toBe(
      "Your Pro trial is canceled. You keep Pro until January 5, 2027 and won't be charged.",
    );
    expect(suitePlanLine({ ...trial, status: "active" })).toBe("Pro plan. Renews January 5, 2027.");
    expect(suitePlanLine({ ...trial, status: "active", cancelAt: end })).toBe(
      "Pro plan. Ends January 5, 2027 and won't renew.",
    );
    expect(suitePlanLine({ ...trial, status: "past_due" })).toMatch(/payment failed/);
    expect(suitePlanLine(null)).toBeNull();
    expect(suitePlanLine({ ...trial, plan: "walkthru" })).toMatch(/^Pro trial/);
    expect(suitePlanLine({ ...trial, plan: "suite" })).toBe(
      "Kal Voe Suite trial. You won't be charged if you cancel before January 5, 2027.",
    );
    expect(suitePlanLine({ ...trial, plan: "suite", cancelAt: end })).toBe(
      "Your Kal Voe Suite trial is canceled. You keep it until January 5, 2027 and won't be charged.",
    );
  });
});

describe("runSuitePlanSync", () => {
  it("refreshes the session and reloads when the server changed the plan", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ changed: true }));
    const refreshSession = vi.fn(async () => ({}));
    const reload = vi.fn();
    const changed = await runSuitePlanSync({ fetchImpl, refreshSession, reload, search: "" });
    expect(changed).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith("/api/billing/suite-sync", { method: "POST" });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("checks once and leaves the page alone when nothing changed", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ changed: false }));
    const reload = vi.fn();
    const changed = await runSuitePlanSync({ fetchImpl, reload, search: "" });
    expect(changed).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps looking after a checkout until the plan turns on", async () => {
    const answers = [{ changed: false }, { changed: false }, { changed: true }];
    const fetchImpl = vi.fn(async () => jsonResponse(answers.shift()));
    const reload = vi.fn();
    const wait = vi.fn(async () => undefined);
    const changed = await runSuitePlanSync({
      fetchImpl,
      reload,
      wait,
      refreshSession: async () => ({}),
      search: "?billing=success",
    });
    expect(changed).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("stops after six tries after a checkout", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ changed: false }));
    const changed = await runSuitePlanSync({
      fetchImpl,
      wait: async () => undefined,
      search: "?billing=success",
    });
    expect(changed).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });

  it("treats a network error as no change", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    });
    const reload = vi.fn();
    await expect(runSuitePlanSync({ fetchImpl, reload, search: "" })).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("useSuitePlanSync", () => {
  function Probe({ enabled }: { enabled: boolean }) {
    useSuitePlanSync(enabled);
    return null;
  }

  it("checks the plan when Home mounts, once even if Settings mounts too", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ changed: false }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <>
        <Probe enabled />
        <Probe enabled />
      </>,
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("does not check for a developer account", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ changed: false }));
    vi.stubGlobal("fetch", fetchMock);
    render(<Probe enabled={false} />);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("useCheckoutReturn", () => {
  function Home({ plan, say }: { plan: "free" | "pro"; say: (text: string) => void }) {
    useSuitePlanSync(plan === "free");
    useCheckoutReturn(plan, say);
    return null;
  }
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("says once that the plan is on and cleans the address", async () => {
    window.history.replaceState(null, "", "/?billing=success&session_id=cs_1&section=projects");
    const say = vi.fn();
    render(<Home plan="pro" say={say} />);
    expect(say.mock.calls).toEqual([["Your Pro plan is on."]]);
    expect(window.location.search).toBe("?section=projects");
  });

  it("says nothing after a checkout the buyer left, and cleans the address", () => {
    window.history.replaceState(null, "", "/?billing=cancelled");
    const say = vi.fn();
    render(<Home plan="free" say={say} />);
    expect(say).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("keeps the address while the plan is still being checked", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    window.history.replaceState(null, "", "/?billing=success");
    const say = vi.fn();
    render(<Home plan="free" say={say} />);
    expect(say).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?billing=success");
  });
});
