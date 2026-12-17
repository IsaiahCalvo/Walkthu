import { describe, expect, it } from "vitest";
import {
  engineScaleToWalkthruScale,
  enginePointToFraction,
  fractionToEnginePoint,
  normalizeQuarterTurn,
  turnedSize,
  walkthruBoxScale,
  walkthruScaleToEngineScale,
} from "./coords";

const upright = { width: 600, height: 400 };

describe("page fractions and engine points", () => {
  it("place the upright page's corners where a clockwise turn puts them", () => {
    // The upright top-left corner, at each turn.
    expect(fractionToEnginePoint({ xPct: 0, yPct: 0 }, upright, 0)).toEqual({ x: 0, y: 0 });
    expect(fractionToEnginePoint({ xPct: 0, yPct: 0 }, upright, 90)).toEqual({ x: 400, y: 0 });
    expect(fractionToEnginePoint({ xPct: 0, yPct: 0 }, upright, 180)).toEqual({ x: 600, y: 400 });
    expect(fractionToEnginePoint({ xPct: 0, yPct: 0 }, upright, 270)).toEqual({ x: 0, y: 600 });
  });

  it("go there and back at every turn", () => {
    for (const turn of [0, 90, 180, 270] as const) {
      const fraction = { xPct: 0.2, yPct: 0.7 };
      const point = fractionToEnginePoint(fraction, upright, turn);
      const size = turnedSize(upright, turn);
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(size.width);
      expect(point.y).toBeLessThanOrEqual(size.height);
      const back = enginePointToFraction(point, upright, turn);
      expect(back.xPct).toBeCloseTo(0.2, 10);
      expect(back.yPct).toBeCloseTo(0.7, 10);
    }
  });

  it("read any angle as the nearest quarter turn", () => {
    expect(normalizeQuarterTurn(-90)).toBe(270);
    expect(normalizeQuarterTurn(450)).toBe(90);
    expect(normalizeQuarterTurn("180")).toBe(180);
    expect(normalizeQuarterTurn(undefined)).toBe(0);
  });
});

describe("zoom between the engines", () => {
  it("is Survey's 1 px per point against Walkthru's 96/72", () => {
    expect(engineScaleToWalkthruScale(1)).toBe(0.75);
    expect(walkthruScaleToEngineScale(1.5)).toBe(2);
    expect(walkthruBoxScale(2)).toBe(1.5);
    expect(walkthruBoxScale(Number.NaN)).toBe(0.75);
  });
});
