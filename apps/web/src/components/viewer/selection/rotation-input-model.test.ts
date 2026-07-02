import { describe, expect, it } from "vitest";
import {
  computeInputPosition,
  normalizeTypedDegrees,
} from "./rotation-input-model";

describe("normalizeTypedDegrees", () => {
  it("normalizes numbers and numeric strings to integers in [0, 360)", () => {
    expect(normalizeTypedDegrees(45)).toBe(45);
    expect(normalizeTypedDegrees("90")).toBe(90);
    expect(normalizeTypedDegrees(360)).toBe(0);
    expect(normalizeTypedDegrees(-10)).toBe(350);
    expect(normalizeTypedDegrees(45.6)).toBe(46);
    expect(normalizeTypedDegrees(725)).toBe(5);
  });

  it("returns null for invalid input", () => {
    expect(normalizeTypedDegrees("")).toBeNull();
    expect(normalizeTypedDegrees("  ")).toBeNull();
    expect(normalizeTypedDegrees("abc")).toBeNull();
    expect(normalizeTypedDegrees(null)).toBeNull();
    expect(normalizeTypedDegrees(undefined)).toBeNull();
    expect(normalizeTypedDegrees(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("computeInputPosition", () => {
  const host = { left: 0, top: 0, width: 800, height: 600 };
  const handle = { left: 392, top: 92, width: 16, height: 16 };

  it("places the pill radially outward from the shape center (upright shape → above)", () => {
    const pos = computeInputPosition(handle, host, { x: 400, y: 300 });
    // Vector points straight up; pill center = handle center - extension.
    // extension = 8 + 16 + 30 = 54 → pill center y = 100 - 54 = 46.
    expect(pos.left).toBeCloseTo(400 - 30);
    expect(pos.top).toBeCloseTo(46 - 14);
  });

  it("places the pill to the right when the handle is right of center", () => {
    const rightHandle = { left: 592, top: 292, width: 16, height: 16 };
    const pos = computeInputPosition(rightHandle, host, { x: 400, y: 300 });
    expect(pos.left).toBeCloseTo(600 + 54 - 30);
    expect(pos.top).toBeCloseTo(300 - 14);
  });

  it("clamps to the host with the edge margin", () => {
    const nearEdge = { left: 2, top: 2, width: 16, height: 16 };
    const pos = computeInputPosition(nearEdge, host, { x: 400, y: 300 });
    expect(pos.left).toBeGreaterThanOrEqual(4);
    expect(pos.top).toBeGreaterThanOrEqual(4);
  });

  it("falls back to directly-above when shapeCenter is null", () => {
    const pos = computeInputPosition(handle, host, null);
    expect(pos.left).toBeCloseTo(400 - 30);
    expect(pos.top).toBeCloseTo(92 - 16 - 28);
  });
});
