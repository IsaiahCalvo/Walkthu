// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ url: "https://db.test" }) }));

import { serverWatch, useServerReached } from "./server-watch";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("is not reached while the server gives no answer, though the browser says online", async () => {
  const { result } = renderHook(() => useServerReached());
  expect(result.current).toBe(true);

  const dead = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
  vi.stubGlobal("fetch", dead);
  await act(async () => {
    await expect(serverWatch.wrap(dead)("https://db.test/rest/v1/nodes")).rejects.toThrow();
    await vi.waitFor(() => expect(serverWatch.isGone()).toBe(true));
  });
  expect(result.current).toBe(false);

  await act(async () => {
    await serverWatch.wrap(async () => new Response("[]"))("https://db.test/rest/v1/nodes");
  });
  expect(result.current).toBe(true);
});

it("tells everything that waits for the connection when a Wi-Fi with no internet comes good", async () => {
  const later = Date.now() + 60_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(later);
  const heard = vi.fn();
  window.addEventListener("online", heard);
  const dead = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
  vi.stubGlobal("fetch", dead);
  const drop = async () => {
    await expect(serverWatch.wrap(dead)("https://db.test/rest/v1/nodes")).rejects.toThrow();
    await vi.waitFor(() => expect(serverWatch.isGone()).toBe(true));
  };
  const answer = () => serverWatch.wrap(async () => new Response("[]"))("https://db.test/rest/v1/nodes");

  await drop();
  expect(heard).not.toHaveBeenCalled();
  await answer();
  expect(heard).toHaveBeenCalledTimes(1);

  // The browser said it itself a moment ago: once is enough.
  clock.mockReturnValue(later + 60_000);
  await drop();
  window.dispatchEvent(new Event("online"));
  await answer();
  expect(heard).toHaveBeenCalledTimes(2);
  window.removeEventListener("online", heard);
  clock.mockRestore();
});
