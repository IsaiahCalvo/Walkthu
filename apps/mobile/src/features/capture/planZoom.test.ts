import { expect, it } from "vitest";
import { MAX_PLAN_ZOOM, setPlanZoom } from "./planGeometry";

const page = { width: 300, height: 200 };
const viewport = { width: 330, height: 700 };
const current = { scale: 2, x: -70, y: 150 };

it("fits width and height of wide and tall plans while staying within pinch limits", () => {
  const height = setPlanZoom("height", current, page, viewport);
  expect(height).toEqual({ scale: 3.5, x: -360, y: 0 });
  const width = setPlanZoom("width", current, { width: 200, height: 300 }, { width: 700, height: 330 });
  expect(width).toEqual({ scale: 3.5, x: 0, y: -360 });
  expect(setPlanZoom("height", current, { ...page, height: 2 }, viewport).scale).toBe(MAX_PLAN_ZOOM);
  expect(setPlanZoom("page", current, page, viewport)).toEqual({ scale: 1, x: 15, y: 250 });
});

it("keeps the same point centered at numeric zoom and rejects invalid sizes", () => {
  const zoomed = setPlanZoom(235, current, page, viewport);
  expect(zoomed.scale).toBe(2.35);
  expect((165 - zoomed.x) / zoomed.scale).toBeCloseTo((165 - current.x) / 2);
  expect((350 - zoomed.y) / zoomed.scale).toBeCloseTo((350 - current.y) / 2);
  expect(setPlanZoom(NaN, current, page, viewport)).toBe(current);
  expect(setPlanZoom("width", current, { ...page, width: 0 }, viewport)).toBe(current);
});
