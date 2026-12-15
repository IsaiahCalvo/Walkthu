// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDocumentRefresh } from "./useDocumentRefresh";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

const events = vi.hoisted(() => ({
  app: new Set<(state: string) => void>(),
  network: new Set<(state: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void>(),
}));

vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_name: string, fn: (state: string) => void) => {
      events.app.add(fn);
      return { remove: () => events.app.delete(fn) };
    },
  },
}));

vi.mock("@react-native-community/netinfo", () => ({
  default: {
    addEventListener: (fn: Parameters<typeof events.network.add>[0]) => {
      events.network.add(fn);
      return () => events.network.delete(fn);
    },
  },
}));

const change = (next: string) => events.app.forEach(fn => fn(next));
const connect = (next: boolean | null) => events.network.forEach(fn => fn({
  isConnected: next, isInternetReachable: next,
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("picks up new web documents when returning to Expo without remounting Home", async () => {
  const web = ["First"];
  let phone: string[] = [];
  const refresh = vi.fn(async () => { phone = web.slice(); });
  renderHook(() => useDocumentRefresh(refresh));
  expect(phone).toEqual(["First"]);
  connect(true);
  change("background");
  web.push("Second");
  await vi.advanceTimersByTimeAsync(180_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  change("active");
  await vi.advanceTimersByTimeAsync(500);
  expect(phone).toEqual(web);
});

it("retries a cold offline list once when connectivity returns, even when the first request is pending", async () => {
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const refresh = vi.fn(async () => {}).mockReturnValueOnce(first);
  renderHook(() => useDocumentRefresh(refresh));
  connect(null);
  connect(false);
  connect(true);
  connect(true);
  await vi.advanceTimersByTimeAsync(500);
  expect(refresh).toHaveBeenCalledTimes(1);
  release();
  await vi.advanceTimersByTimeAsync(500);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("refreshes an open list without polling offline or after leaving Documents", async () => {
  const refresh = vi.fn(async () => {});
  const { unmount } = renderHook(() => useDocumentRefresh(refresh));
  connect(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  connect(false);
  await vi.advanceTimersByTimeAsync(180_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  act(() => unmount());
  expect(events.app.size).toBe(0);
  expect(events.network.size).toBe(0);
  connect(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("coalesces a background reconnect and a foreground event, using the latest refresh callback", async () => {
  const initial = vi.fn(async () => {});
  const latest = vi.fn(async () => {});
  const { rerender } = renderHook(fn => useDocumentRefresh(fn), { initialProps: initial });
  change("background");
  connect(false);
  connect(true);
  rerender(latest);
  await vi.advanceTimersByTimeAsync(500);
  expect(latest).not.toHaveBeenCalled();
  change("active");
  connect(true);
  await vi.advanceTimersByTimeAsync(500);
  expect(initial).toHaveBeenCalledTimes(1);
  expect(latest).toHaveBeenCalledTimes(1);
});

it("doesn't refresh the previous account after its pending request resolves", async () => {
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const refresh = vi.fn(async () => {}).mockReturnValueOnce(first);
  const { unmount } = renderHook(() => useDocumentRefresh(refresh));
  change("background");
  change("active");
  unmount();
  release();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(refresh).toHaveBeenCalledTimes(1);
});
