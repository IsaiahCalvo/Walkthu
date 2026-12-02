// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const navigateTo = vi.fn();
vi.mock("./navigation", () => ({ navigateTo: (to: string) => navigateTo(to), triggerRouterRefresh: vi.fn() }));

import { AUTH_ACTIONS_MODULE, invokeServerAction } from "./action-client";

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
