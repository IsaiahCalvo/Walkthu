import { describe, expect, it } from "vitest";
import { boundPlan, fitPage, PLAN_GAP, zoomAt, zoomFromToolbar } from "./planGeometry";

describe("plan viewport transform", () => {
  it("keeps the touched plan point under the pinch focal point", () => {
    expect(zoomAt({ x: 20, y: 10, scale: 1 }, { x: 100, y: 70 }, 2))
      .toEqual({ x: -60, y: -50, scale: 2 });
  });

  it("clamps zoom and keeps the page inside the viewport", () => {
    const zoomed = zoomAt({ x: 0, y: 0, scale: 1 }, { x: 0, y: 0 }, 10);
    expect(zoomed.scale).toBe(5);
    expect(boundPlan({ ...zoomed, x: 40, y: -900 }, { width: 40, height: 100 }, { width: 400, height: 300 }))
      .toEqual({ scale: 5, x: 100, y: -200 });
  });
});

describe("plan View controls", () => {
  const viewport = { width: 300, height: 500 };
  const fitted = { scale: 1, x: 12, y: 181 };
  const widePage = fitPage(viewport, 2, PLAN_GAP);

  it("keeps the viewport center on the same plan point and steps from the target during a glide", () => {
    const firstStep = zoomFromToolbar("in", fitted, 1, widePage, viewport);
    expect(firstStep.scale).toBeCloseTo(1.2);
    const secondStep = zoomFromToolbar("in", fitted, firstStep.scale, widePage, viewport);
    expect(secondStep.scale).toBeCloseTo(1.44);
    expect((150 - secondStep.x) / secondStep.scale).toBeCloseTo(150 - fitted.x);
    expect((250 - secondStep.y) / secondStep.scale).toBeCloseTo(250 - fitted.y);
    expect(zoomFromToolbar("out", secondStep, secondStep.scale, widePage, viewport).scale).toBeCloseTo(1.2);
  });

  it("fits page, width, and height with the same gutter as the initial fit", () => {
    const zoomed = { scale: 3, x: -100, y: -200 };
    expect(zoomFromToolbar("fit-page", zoomed, 3, widePage, viewport)).toEqual(fitted);
    const fitHeight = zoomFromToolbar("fit-height", zoomed, 3, widePage, viewport);
    expect(fitHeight.scale * widePage.height).toBeCloseTo(500 - PLAN_GAP * 2);
    const tallPage = fitPage(viewport, 0.4, PLAN_GAP);
    const fitWidth = zoomFromToolbar("fit-width", zoomed, 3, tallPage, viewport);
    expect(fitWidth.scale * tallPage.width).toBeCloseTo(300 - PLAN_GAP * 2);
  });
});

it.each([0, -1])("uses a unit scale when the starting scale is %s", (scale) => {
  expect(zoomAt({ x: 20, y: 10, scale }, { x: 100, y: 70 }, 2))
    .toEqual({ x: -60, y: -50, scale: 2 });
});
