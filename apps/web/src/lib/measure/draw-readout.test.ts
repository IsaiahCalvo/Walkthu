import { describe, expect, it } from "vitest";
import { drawAngleDegrees, drawReadout } from "./draw-readout";
import { scaleFromPreset } from "./measure-scale";

describe("draw readout", () => {
  it("computes whole-degree angles with 0 right, 90 up, 180 left, 270 down", () => {
    const o = { x: 100, y: 100 };
    expect(drawAngleDegrees(o, { x: 200, y: 100 })).toBe(0);
    expect(drawAngleDegrees(o, { x: 100, y: 0 })).toBe(90);
    expect(drawAngleDegrees(o, { x: 0, y: 100 })).toBe(180);
    expect(drawAngleDegrees(o, { x: 100, y: 200 })).toBe(270);
    expect(drawAngleDegrees(o, { x: 200, y: 0 })).toBe(45);
    expect(drawAngleDegrees(o, o)).toBe(0);
  });

  it("formats unscaled and scaled readouts and flips inside page edges", () => {
    const r = drawReadout({ x: 0, y: 100 }, { x: 288, y: 100 }, null, 1, {
      width: 612,
      height: 792,
    })!;
    expect(r.text).toBe("4 in · 0°");
    expect(r.x).toBeGreaterThan(288);
    expect(r.y).toBeGreaterThan(100);

    const quarter = scaleFromPreset("1/4")!;
    const scaled = drawReadout({ x: 0, y: 0 }, { x: 72, y: 0 }, quarter, 1)!;
    expect(scaled.text).toBe(`4' 0" · 0°`);
    expect(scaled.text).not.toContain("no scale");

    const edge = drawReadout({ x: 500, y: 780 }, { x: 600, y: 780 }, null, 1, {
      width: 612,
      height: 792,
    })!;
    expect(edge.x).toBeLessThan(600);
    expect(edge.y).toBeLessThan(780);

    expect(drawReadout({ x: 1, y: 1 }, { x: 1, y: 1 }, null)).toBeNull();
  });
});
