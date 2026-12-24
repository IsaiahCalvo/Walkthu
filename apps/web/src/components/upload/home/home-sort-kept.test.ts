// @vitest-environment jsdom

import { afterEach, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { resetHomeListStores, useHomeSort } from "./home-columns";
import { HOME_SORT_KEY, readHomeSort, writeHomeSort } from "./home-sort";

const NEWEST = { key: "edited", dir: "desc" };

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetHomeListStores();
});

it("keeps the picked order for the next visit", () => {
  const first = renderHook(() => useHomeSort());
  expect(first.result.current[0]).toEqual(NEWEST);
  act(() => first.result.current[1]({ key: "name", dir: "asc" }));
  expect(first.result.current[0]).toEqual({ key: "name", dir: "asc" });
  first.unmount();
  resetHomeListStores(); // a reload
  expect(renderHook(() => useHomeSort()).result.current[0]).toEqual({ key: "name", dir: "asc" });
});

it("falls back to newest edit first on anything it can't read", () => {
  for (const bad of ["{", "null", '"name"', '{"key":"colour","dir":"asc"}', '{"key":"name","dir":"up"}']) {
    window.localStorage.setItem(HOME_SORT_KEY, bad);
    expect(readHomeSort(), bad).toEqual(NEWEST);
  }
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  expect(readHomeSort(blocked)).toEqual(NEWEST);
  expect(() => writeHomeSort({ key: "size", dir: "asc" }, blocked)).not.toThrow();
});
