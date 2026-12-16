import { expect, it } from "vitest";
import { zoomStep } from "./zoomStep";

it("steps zoom by 1.25x and stays between 100% and 2000%", () => {
  expect(zoomStep(100, 1)).toBe(125);
  expect(zoomStep(125, 1)).toBe(156);
  expect(zoomStep(125, -1)).toBe(100);
  expect(zoomStep(110, -1)).toBe(100);
  expect(zoomStep(1900, 1)).toBe(2000);
});
