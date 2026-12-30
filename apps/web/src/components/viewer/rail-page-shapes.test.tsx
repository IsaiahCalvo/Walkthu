// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { noteRailPageShape, railPageShape, resetRailPageShapes, useRailPageShapes } from "./rail-page-shapes";

beforeEach(() => {
  vi.useFakeTimers();
  resetRailPageShapes();
});
afterEach(() => {
  resetRailPageShapes();
  vi.useRealTimers();
});

const letter = { width: 612, height: 792 };
const plan = { width: 1224, height: 792 };

it("draws the Pages list in a few steps, not once for every page of a big set", async () => {
  let draws = 0;
  const { result } = renderHook(() => {
    draws += 1;
    return useRailPageShapes();
  });
  const before = draws;
  // pdf.js answers for one page at a time, each in its own turn.
  for (let page = 0; page < 1500; page += 1) {
    await act(async () => {
      noteRailPageShape("f", page, page % 7 ? plan : letter);
      await vi.advanceTimersByTimeAsync(1);
    });
    // The first page's shape is there at once.
    if (page === 0) expect(railPageShape(result.current, "f", 0)).toEqual(letter);
  }
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(draws - before).toBeLessThan(12);
  expect(railPageShape(result.current, "f", 1499)).toEqual(plan);
  expect(railPageShape(result.current, "f", 1498)).toEqual(letter);
});

it("doesn't draw the list again for pages that have the shape it shows", async () => {
  let draws = 0;
  renderHook(() => {
    draws += 1;
    return useRailPageShapes();
  });
  await act(async () => { noteRailPageShape("f", 0, plan); await vi.advanceTimersByTimeAsync(400); });
  const settled = draws;
  await act(async () => { noteRailPageShape("f", 1, { ...plan }); await vi.advanceTimersByTimeAsync(400); });
  expect(draws).toBe(settled);
});
