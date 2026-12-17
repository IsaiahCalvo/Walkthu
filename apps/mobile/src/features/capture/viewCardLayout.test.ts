import { expect, it } from "vitest";
import { fitWord, marksHiddenBottom, viewCardWidth } from "./viewCardLayout";
import { zoomStep } from "./zoomStep";

it("sizes the View card as Survey's phone card: 264 wide, 8pt in from each side on a narrow screen", () => {
  expect(viewCardWidth(390)).toBe(264);
  expect(viewCardWidth(320)).toBe(264);
  expect(viewCardWidth(260)).toBe(244);
});

it("names the fit in use under Fit, and Custom once a pinch or a step leaves it", () => {
  expect([fitWord("page"), fitWord("width"), fitWord("height"), fitWord(null)]).toEqual(["Page", "Width", "Height", "Custom"]);
});

it("steps 1.25x a tap, as Survey's minus and plus", () => {
  expect(zoomStep(100, 1)).toBe(125);
  expect(zoomStep(125, 1)).toBe(156);
  expect(zoomStep(156, -1)).toBe(125);
  expect(zoomStep(100, -1)).toBe(100);
  expect(zoomStep(1900, 1)).toBe(2000);
});

it("stands the Marks hidden notice 8pt clear of the dock, or of the pinned row when it shows", () => {
  expect(marksHiddenBottom(null)).toBe(8);
  expect(marksHiddenBottom(8)).toBe(68);
  expect(marksHiddenBottom(56)).toBe(116);
});
