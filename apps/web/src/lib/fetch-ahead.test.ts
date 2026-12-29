// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchAhead } from "./fetch-ahead";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("fetches one part at a time, past one that fails, until stopped", async () => {
  const asked: string[] = [];
  const part = (name: string, fails = false) => () => {
    asked.push(name);
    return fails ? Promise.reject(new Error("offline")) : Promise.resolve();
  };
  const stop = fetchAhead([part("a", true), part("b"), part("c")]);
  expect(asked).toEqual([]);
  await vi.advanceTimersByTimeAsync(1500);
  expect(asked).toEqual(["a"]);
  await vi.advanceTimersByTimeAsync(1500);
  expect(asked).toEqual(["a", "b"]);
  stop();
  await vi.advanceTimersByTimeAsync(5000);
  expect(asked).toEqual(["a", "b"]);
});
