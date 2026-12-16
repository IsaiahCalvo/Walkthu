import { describe, expect, it } from "vitest";
import { boundPlan, zoomAt } from "./planGeometry";

describe("plan viewport transform", () => {
  it("keeps the touched plan point under the pinch focal point", () => {
    expect(zoomAt({ x: 20, y: 10, scale: 1 }, { x: 100, y: 70 }, 2))
      .toEqual({ x: -60, y: -50, scale: 2 });
  });

  it("clamps zoom and keeps the page inside the viewport", () => {
    const zoomed = zoomAt({ x: 0, y: 0, scale: 1 }, { x: 0, y: 0 }, 30);
    expect(zoomed.scale).toBe(20);
    expect(boundPlan({ ...zoomed, x: 40, y: -1900 }, { width: 40, height: 100 }, { width: 400, height: 300 }))
      .toEqual({ scale: 20, x: 0, y: -1700 });
    expect(boundPlan({ ...zoomed, scale: 5, x: 40, y: -900 }, { width: 40, height: 100 }, { width: 400, height: 300 }))
      .toEqual({ scale: 5, x: 100, y: -200 });
  });
});

it.each([0, -1])("uses a unit scale when the starting scale is %s", (scale) => {
  expect(zoomAt({ x: 20, y: 10, scale }, { x: 100, y: 70 }, 2))
    .toEqual({ x: -60, y: -50, scale: 2 });
});
