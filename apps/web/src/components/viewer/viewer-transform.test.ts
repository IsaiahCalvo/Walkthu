import { describe, expect, it } from "vitest";
import {
  MAX_SETTLED_RASTER_SCALE,
  WHEEL_DELTA_LINE_PX,
  clamp,
  clampTransform,
  normalizeWheelDelta,
  rasterTargetForDisplayScale,
} from "./viewer-transform";

describe("viewer transform model", () => {
  it("clamps numbers inside inclusive bounds", () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it("picks PDF raster targets from display scale", () => {
    expect(rasterTargetForDisplayScale(0.5)).toBeCloseTo(0.75);
    expect(rasterTargetForDisplayScale(0.05)).toBe(0.25);
    expect(rasterTargetForDisplayScale(1)).toBe(1.5);
    expect(rasterTargetForDisplayScale(3)).toBe(3);
    // The full-page raster stops at 1400%; deeper, the detail tile owns sharpness.
    expect(rasterTargetForDisplayScale(99)).toBe(MAX_SETTLED_RASTER_SCALE);
    expect(MAX_SETTLED_RASTER_SCALE).toBe(14);
  });

  it("normalizes wheel deltas from pixel, line, and page modes", () => {
    expect(normalizeWheelDelta(12, 0, 800)).toBe(12);
    expect(normalizeWheelDelta(2, 1, 800)).toBe(2 * WHEEL_DELTA_LINE_PX);
    expect(normalizeWheelDelta(1.5, 2, 800)).toBe(1200);
  });

  it("passes through transforms before dimensions are measurable", () => {
    const raw = { tx: 10, ty: 20, scale: 2 };

    expect(clampTransform(raw, 0, 600, 800, 900)).toBe(raw);
    expect(clampTransform(raw, 800, 600, 0, 900)).toBe(raw);
  });

  it("centers content that is smaller than the viewport", () => {
    expect(
      clampTransform(
        { tx: -999, ty: -999, scale: 1 },
        1000,
        800,
        400,
        300,
      ),
    ).toEqual({ tx: 300, ty: 250, scale: 1 });
  });

  it("clamps large content to pan bounds", () => {
    expect(
      clampTransform(
        { tx: 100, ty: -2000, scale: 2 },
        1000,
        800,
        900,
        800,
      ),
    ).toEqual({ tx: 0, ty: -800, scale: 2 });
  });
});
