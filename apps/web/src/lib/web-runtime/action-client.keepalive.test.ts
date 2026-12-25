// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { invokeServerAction } from "./action-client";

afterEach(() => vi.restoreAllMocks());

// KAL-1005: what was typed last goes out as the page closes, which cut the request off.
it("lets a small save outlive a page that is closing or hidden", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ok: true, result: 1 }));
  const send = async (text: string) => {
    await invokeServerAction("app/x", "saveAction", [{ text }]);
    return fetch.mock.lastCall?.[1]?.keepalive;
  };
  expect(await send("a")).toBeUndefined();

  window.dispatchEvent(new Event("pagehide"));
  expect(await send("a")).toBe(true);
  // A browser refuses a large body on such a request.
  expect(await send("a".repeat(70_000))).toBeUndefined();
  window.dispatchEvent(new Event("pageshow"));
  expect(await send("a")).toBeUndefined();

  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  expect(await send("a")).toBe(true);
});
