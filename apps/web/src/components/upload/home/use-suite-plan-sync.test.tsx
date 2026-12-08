// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: { refreshSession: vi.fn(async () => ({})) } }),
}));

import {
  resetSuitePlanSyncForTests,
  runSuitePlanSync,
  useSuitePlanSync,
} from "./use-suite-plan-sync";

function jsonResponse(body: unknown) {
  return { json: async () => body } as Response;
}

afterEach(() => {
  resetSuitePlanSyncForTests();
  vi.unstubAllGlobals();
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
