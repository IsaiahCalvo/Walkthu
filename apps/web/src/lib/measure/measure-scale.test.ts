import { describe, expect, it } from "vitest";
import {
  formatMeasureArea,
  formatMeasureLength,
  isValidAnnotationMeasure,
  isValidMeasureScale,
  parseRealLength,
  polygonAreaPt,
  polylineLengthPt,
  polylineMidpoint,
  scaleFromCalibration,
  scaleFromPreset,
} from "./measure-scale";

describe("measure scale", () => {
  it("builds preset and calibrated scales in PDF points", () => {
    expect(scaleFromPreset("1/4")).toEqual({ ptPerUnit: 18, unit: "ft", label: '1/4" = 1\'' });
    expect(scaleFromPreset("nope")).toBeNull();
    expect(scaleFromCalibration(360, 20, "ft")).toEqual({
      ptPerUnit: 18,
      unit: "ft",
      label: "20 ft (calibrated)",
    });
    expect(scaleFromCalibration(0, 20, "ft")).toBeNull();
    expect(scaleFromCalibration(100, -1, "m")).toBeNull();
  });

  it("formats feet as feet and inches, metric to two places", () => {
    const quarter = scaleFromPreset("1/4")!;
    // 4.5 paper inches at 1/4" = 1' is 18 feet.
    expect(formatMeasureLength(4.5 * 72, quarter)).toBe(`18' 0"`);
    expect(formatMeasureLength(18 * 12.5, quarter)).toBe(`12' 6"`);
    expect(formatMeasureLength(18 * 11.999, quarter)).toBe(`12' 0"`);
    expect(formatMeasureLength(72, scaleFromPreset("1:100")!)).toBe("2.54 m");
    expect(formatMeasureLength(144, undefined)).toBe("2 in (no scale)");
    expect(formatMeasureArea(18 * 18 * 200, quarter)).toBe("200.00 sq ft");
  });

  it("measures runs and rings", () => {
    const run = [{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 30, y: 100 }];
    expect(polylineLengthPt(run)).toBe(110);
    expect(polylineMidpoint(run)).toEqual({ x: 30, y: 45 });
    expect(polygonAreaPt([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 0 }])).toBe(50);
  });

  it("reads lengths written the way plans write them", () => {
    expect(parseRealLength(`20'`, "ft")).toBe(20);
    expect(parseRealLength(`20' 6"`, "ft")).toBe(20.5);
    expect(parseRealLength(`20'-6"`, "ft")).toBe(20.5);
    expect(parseRealLength("20-6", "ft")).toBe(20.5);
    expect(parseRealLength(`12 1/2"`, "in")).toBe(12.5);
    expect(parseRealLength("6 m", "ft")).toBeCloseTo(19.685, 3);
    expect(parseRealLength("450mm", "m")).toBeCloseTo(0.45, 6);
    expect(parseRealLength("3.5", "m")).toBe(3.5);
    expect(parseRealLength("abc", "ft")).toBeNull();
    expect(parseRealLength("0", "ft")).toBeNull();
  });

  it("checks scales and measures the way the database does", () => {
    const scale = scaleFromPreset("1/8")!;
    expect(isValidMeasureScale(scale)).toBe(true);
    expect(isValidMeasureScale({ ...scale, extra: 1 })).toBe(false);
    expect(isValidMeasureScale({ ...scale, unit: "mi" })).toBe(false);
    expect(isValidMeasureScale({ ...scale, ptPerUnit: 0 })).toBe(false);
    expect(isValidMeasureScale({ ...scale, label: "x".repeat(161) })).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "line")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "polyline")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "area", scale }, "polygon")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "length" }, "line")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "area", scale }, "line")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "rect")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, undefined)).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale, x: 1 }, "line")).toBe(false);
  });
});
