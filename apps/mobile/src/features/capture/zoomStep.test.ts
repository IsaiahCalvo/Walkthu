import { expect, it } from "vitest";
import { zoomStep } from "./zoomStep";

it("steps zoom by 1.25x and stays between 100% and 2000%", () => {
  expect(zoomStep(100, 1)).toBe(125);
  expect(zoomStep(125, 1)).toBe(156);
  expect(zoomStep(125, -1)).toBe(100);
  expect(zoomStep(110, -1)).toBe(100);
  expect(zoomStep(1900, 1)).toBe(2000);
});

it("holds a step out to the view's own limit, under 100% in the page column", () => {
  expect(zoomStep(100, -1, 62)).toBe(80);
  expect(zoomStep(64, -1, 62)).toBe(62);
  expect(zoomStep(62, -1, 62)).toBe(62);
  expect(zoomStep(62, 1, 62)).toBe(78);
});
