// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useGuestNeedsAccount } from "./guest-sign-in";

vi.mock("@/lib/env", () => ({
  getPublicSupabaseEnv: () => ({ url: "https://auth.example", publishableKey: "public" }),
}));

afterEach(() => vi.unstubAllGlobals());

const answer = (body: unknown) => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body)));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

it("says so when the sign-in service takes no guests", async () => {
  const fetch = answer({ external: { anonymous_users: false } });
  const { result } = renderHook(() => useGuestNeedsAccount());
  await waitFor(() => expect(result.current).toBe(true));
  expect(fetch).toHaveBeenCalledWith("https://auth.example/auth/v1/settings", { headers: { apikey: "public" } });
});

it.each([{ external: { anonymous_users: true } }, {}])("stays quiet when guests are open or it can't tell: %o", async (body) => {
  const fetch = answer(body);
  const { result } = renderHook(() => useGuestNeedsAccount());
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 10));
  expect(result.current).toBe(false);
});
