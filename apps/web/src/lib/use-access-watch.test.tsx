// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ACCESS_CHECK_MS, useAccessWatch, type AccessAnswer } from "./use-access-watch";

let answers: AccessAnswer[] = [];
let last: AccessAnswer = "open";
const check = vi.fn(async () => {
  last = answers.shift() ?? last;
  return last;
});
let visibility = "visible";

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  last = "open";
  check.mockClear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility as DocumentVisibilityState,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("ends when access is taken away, and opens again when it is given back (#1017)", async () => {
  const { result } = renderHook(() => useAccessWatch(check));
  await pass(0);
  expect(result.current).toBe(false);
  last = "ended";
  await pass(ACCESS_CHECK_MS);
  expect(result.current).toBe(true);
  last = "open";
  await pass(ACCESS_CHECK_MS);
  expect(result.current).toBe(false);
});

it("a single odd answer, or no answer, changes nothing", async () => {
  const { result } = renderHook(() => useAccessWatch(check));
  await pass(0);
  answers = ["ended", "open"];
  await pass(ACCESS_CHECK_MS);
  expect(result.current).toBe(false);
  last = "unknown";
  await pass(ACCESS_CHECK_MS);
  expect(result.current).toBe(false);
  check.mockRejectedValueOnce(new Error("offline"));
  await pass(ACCESS_CHECK_MS);
  expect(result.current).toBe(false);
});

it("asks nothing while the tab is hidden, and at once when it comes back", async () => {
  renderHook(() => useAccessWatch(check));
  await pass(0);
  check.mockClear();
  visibility = "hidden";
  await pass(ACCESS_CHECK_MS * 3);
  expect(check).not.toHaveBeenCalled();
  visibility = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  await pass(0);
  expect(check).toHaveBeenCalledOnce();
});

it("asks nothing with no check to make, and stays ended while it rests", async () => {
  last = "ended";
  const { result, rerender } = renderHook(
    ({ on }: { on: boolean }) => useAccessWatch(on ? check : null),
    { initialProps: { on: false } },
  );
  await pass(ACCESS_CHECK_MS);
  expect(check).not.toHaveBeenCalled();
  rerender({ on: true });
  await pass(0);
  expect(result.current).toBe(true);
  rerender({ on: false });
  expect(result.current).toBe(true);
});
