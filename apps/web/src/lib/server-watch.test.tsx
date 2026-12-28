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
