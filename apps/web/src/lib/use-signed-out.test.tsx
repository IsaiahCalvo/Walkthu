// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSignedOut } from "./use-signed-out";

const mocks = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => void),
  session: null as unknown,
  unsubscribe: vi.fn(),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: mocks.session } }),
      onAuthStateChange: (listener: typeof mocks.listener) => {
        mocks.listener = listener;
        return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
      },
    },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.session = null;
  mocks.listener = null;
});
afterEach(() => vi.useRealTimers());

const send = async (event: string, session: unknown) => {
  await act(async () => {
    mocks.listener?.(event, session);
    await vi.advanceTimersByTimeAsync(1_100);
  });
};

it("says so when the sign-in ends, and stops once there is one again", async () => {
  const { result } = renderHook(() => useSignedOut(true));
  await send("INITIAL_SESSION", { user: {} });
  expect(result.current).toBe(false);
  await send("SIGNED_OUT", null);
  expect(result.current).toBe(true);
  await send("SIGNED_IN", { user: {} });
  expect(result.current).toBe(false);
});

it("stays quiet when another tab already has a new session", async () => {
  const { result } = renderHook(() => useSignedOut(true));
  mocks.session = { user: {} };
  await send("SIGNED_OUT", null);
  expect(result.current).toBe(false);
});

it("asks nothing while off", () => {
  renderHook(() => useSignedOut(false));
  expect(mocks.listener).toBeNull();
});
