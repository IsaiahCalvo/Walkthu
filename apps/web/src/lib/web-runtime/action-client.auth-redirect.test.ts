// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const navigateTo = vi.fn();
vi.mock("./navigation", () => ({ navigateTo: (to: string) => navigateTo(to), triggerRouterRefresh: vi.fn() }));

import { SESSION_CHECK_UNAVAILABLE_MESSAGE } from "@/lib/auth-errors";
import { clearDeviceWalkthroughsForTests, markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import {
  AUTH_ACTIONS_MODULE,
  invokeServerAction,
  isSessionCheckOutageRedirect,
  ServerActionError,
} from "./action-client";

// Walkthru #563: signing in from a saved walk link came back to the sign-in
// form. The sign-in redirect must load the walk as a fresh page, so the new
// session is read before the walk route checks for it.

afterEach(() => {
  vi.restoreAllMocks();
  navigateTo.mockReset();
});

it("the auth module id is the one the actions plugin gives app/auth/actions.ts", async () => {
  const pluginSource = readFileSync(join(__dirname, "../../../vite-plugin-server-actions.mjs"), "utf8");
  // toModuleId: the path under src with its extension dropped.
  expect(pluginSource).toContain('return rel.replace(/\\.(ts|tsx|js|jsx|mjs)$/, "");');
  expect(AUTH_ACTIONS_MODULE).toBe("app/auth/actions");
});

it("a sign-in redirect to a walk loads it as a fresh page", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: "/walkthroughs/w1" }), {
      headers: { "content-type": "application/json" },
    }),
  );
  const assign = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);

  await invokeServerAction(AUTH_ACTIONS_MODULE, "signInAction", [new FormData()]);

  expect(assign).toHaveBeenCalledWith("/walkthroughs/w1");
  expect(navigateTo).not.toHaveBeenCalled();
});

it("other actions still move within the app", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: "/walkthroughs/w1" }), {
      headers: { "content-type": "application/json" },
    }),
  );
  await invokeServerAction("app/actions/share-actions", "acceptShare", []);
  expect(navigateTo).toHaveBeenCalledWith("/walkthroughs/w1");
});

// Walkthru #1093: a backend stall made the session check fail mid-walk and
// the app sent testers to the sign-in page. A stall must not sign anyone out.
function outageRedirect(next = "/walkthroughs/w1") {
  const params = new URLSearchParams({ error: SESSION_CHECK_UNAVAILABLE_MESSAGE, next });
  return `/auth?${params.toString()}`;
}

it("a session check that failed on a stall keeps the person on their page", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: outageRedirect() }), {
      headers: { "content-type": "application/json" },
    }),
  );
  const assign = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);

  const call = invokeServerAction("app/actions/walkthrough-actions", "saveNode", []);
  await expect(call).rejects.toBeInstanceOf(ServerActionError);
  await expect(call).rejects.toMatchObject({ isTransportError: true, status: 503 });
  expect(assign).not.toHaveBeenCalled();
  expect(navigateTo).not.toHaveBeenCalled();
});

const SAYS_WHY = "notice=Your+sign-in+expired.+Sign+in+again+to+keep+saving.";

it("a real sign-out still goes to sign-in", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: "/auth?next=%2Fwalkthroughs%2Fw1" }), {
      headers: { "content-type": "application/json" },
    }),
  );
  const assign = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);

  // The call itself fails like a lost connection, so the outboxes keep what it
  // was saving until the person is back (#1075).
  await expect(invokeServerAction("app/actions/walkthrough-actions", "saveNode", []))
    .rejects.toMatchObject({ isTransportError: true, status: 401 });
  expect(assign).toHaveBeenCalledWith(`/auth?next=%2Fwalkthroughs%2Fw1&${SAYS_WHY}`);
});

it("a sign-out in the middle of a walk comes back to that walk", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: "/auth" }), {
      headers: { "content-type": "application/json" },
    }),
  );
  const assign = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({
    ...window.location, pathname: "/walkthroughs/w1", search: "?page=2", assign,
  } as unknown as Location);

  await expect(invokeServerAction("app/actions/node-actions", "updateNodeAction", [])).rejects.toThrow("sign-in expired");
  expect(assign).toHaveBeenCalledWith(`/auth?${SAYS_WHY}&next=%2Fwalkthroughs%2Fw1%3Fpage%3D2`);
});

it("tells an outage redirect from a sign-out", () => {
  expect(isSessionCheckOutageRedirect(outageRedirect())).toBe(true);
  expect(isSessionCheckOutageRedirect("/auth")).toBe(false);
  expect(isSessionCheckOutageRedirect("/auth?error=Something%20else")).toBe(false);
  expect(isSessionCheckOutageRedirect("/walkthroughs/w1")).toBe(false);
});

// KAL-1005: a guest on a view link was sent to the sign-in page by a call that
// wants an account.
it("a guest on a view link is never sent to sign in", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ ok: true, __redirect: "/auth" }), {
      headers: { "content-type": "application/json" },
    }),
  );
  const assign = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({
    ...window.location,
    pathname: "/shared/tok",
    assign,
  } as Location);
  await expect(invokeServerAction("app/actions/audio-actions", "x", [])).rejects.toBeInstanceOf(
    ServerActionError,
  );
  expect(assign).not.toHaveBeenCalled();
});

// A guest's file is only on this device: asking the server about it could only
// end on the sign-in page, which took the file off the screen (KAL-1018).
it("never asks the server about a file kept on this device", async () => {
  const asked = vi.spyOn(globalThis, "fetch");
  markDeviceWalkthrough("w-device");
  try {
    await expect(invokeServerAction("app/actions/share-actions", "listDeleted", [{ walkthroughId: "w-device" }]))
      .rejects.toThrow("only on this device");
    await expect(invokeServerAction("app/actions/share-actions", "listDeleted", ["w-device"]))
      .rejects.toThrow("only on this device");
    expect(asked).not.toHaveBeenCalled();
  } finally {
    clearDeviceWalkthroughsForTests();
  }
});
