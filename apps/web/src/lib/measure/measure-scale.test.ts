import { describe, expect, it } from "vitest";
import {
  angleLabelPosition,
  formatMeasureAngle,
  formatMeasureArea,
  formatMeasureLength,
  isMeasureKind,
  isValidAnnotationMeasure,
  isValidMeasureScale,
  measureAngleDegrees,
  parseRealLength,
  polygonAreaPt,
  polylineLengthPt,
  polylineMidpoint,
  MEASURE_PRESETS,
  paperInchesPerRealInch,
  scaleFromCalibration,
  scaleFromPaperInches,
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

  it("measures angles, formats them to one decimal, and places the label inside the corner", () => {
    expect(measureAngleDegrees({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90, 6);
    expect(measureAngleDegrees({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: -1, y: 0.0001 })).toBeCloseTo(180, 1);
    expect(measureAngleDegrees({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeNull();
    expect(formatMeasureAngle(56.31)).toBe("56.3°");
    expect(formatMeasureAngle(90)).toBe("90.0°");

    const pos = angleLabelPosition({ x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 100 });
    expect(pos.x).toBeCloseTo(pos.y, 6);
    expect(Math.hypot(pos.x, pos.y)).toBeCloseTo(35, 6);

    // Straight (180°) corner falls back to perpendicular to arm `a`.
    const straightPos = angleLabelPosition({ x: 100, y: 0 }, { x: 0, y: 0 }, { x: -100, y: 0 });
    expect(straightPos.x).toBeCloseTo(0, 6);
    expect(Math.abs(straightPos.y)).toBeCloseTo(35, 6);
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
    expect(isMeasureKind("length")).toBe(true);
    expect(isMeasureKind("area")).toBe(true);
    expect(isMeasureKind("perimeter")).toBe(true);
    expect(isMeasureKind("angle")).toBe(true);
    expect(isMeasureKind("volume")).toBe(true);
    expect(isMeasureKind("weight")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "volume", depth: 9, scale }, "polygon")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "volume", scale }, "polygon")).toBe(false);
    expect(isValidMeasureScale(scale)).toBe(true);
    expect(isValidMeasureScale({ ...scale, extra: 1 })).toBe(false);
    expect(isValidMeasureScale({ ...scale, unit: "mi" })).toBe(false);
    expect(isValidMeasureScale({ ...scale, ptPerUnit: 0 })).toBe(false);
    expect(isValidMeasureScale({ ...scale, label: "x".repeat(161) })).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "line")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "polyline")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "area", scale }, "polygon")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "angle" }, "polyline")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "angle" }, "line")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length" }, "line")).toBe(true);
    expect(isValidAnnotationMeasure({ kind: "area", scale }, "line")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, "rect")).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale }, undefined)).toBe(false);
    expect(isValidAnnotationMeasure({ kind: "length", scale, x: 1 }, "line")).toBe(false);
  });
});

it("reads a job file's page scale in the words of the scale list", () => {
  const labelOf = (perRealInch: number) => scaleFromPaperInches(perRealInch)?.label;
  expect(labelOf(1 / 96)).toBe(`1/8" = 1'`);
  expect(labelOf(1 / 240)).toBe(`1" = 20'`);
  expect(labelOf(1 / 128)).toBe(`3/32" = 1'`);
  expect(labelOf(1 / 100)).toBe(`0.12" = 1'`);
  expect(labelOf(0)).toBeUndefined();
  for (const { id } of MEASURE_PRESETS) {
    const scale = scaleFromPreset(id)!;
    const back = scaleFromPaperInches(paperInchesPerRealInch(scale))!;
    expect(paperInchesPerRealInch(back)).toBeCloseTo(paperInchesPerRealInch(scale), 8);
  }
});
