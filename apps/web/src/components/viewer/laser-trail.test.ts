import { describe, expect, it } from "vitest";
import {
  LASER_FADE_MS,
  LASER_HOLD_MS,
  LASER_MAX_POINTS,
  addLaserPoint,
  laserGone,
  laserOpacity,
  laserPath,
} from "./laser-trail";

describe("laser trail", () => {
  it("skips tiny steps and bad numbers", () => {
    const one = addLaserPoint([], 10, 10);
    expect(one).toEqual([{ x: 10, y: 10 }]);
    expect(addLaserPoint(one, 10.5, 10.5)).toBe(one);
    expect(addLaserPoint(one, Number.NaN, 4)).toBe(one);
    expect(addLaserPoint(one, 20, 10)).toHaveLength(2);
  });

  it("keeps only the newest points of a long stroke", () => {
    let points = addLaserPoint([], 0, 0);
    for (let i = 1; i <= LASER_MAX_POINTS + 5; i += 1) points = addLaserPoint(points, i * 2, 0);
    expect(points).toHaveLength(LASER_MAX_POINTS);
    expect(points[points.length - 1]).toEqual({ x: (LASER_MAX_POINTS + 5) * 2, y: 0 });
  });

  it("draws a smooth path", () => {
    expect(laserPath([])).toBe("");
    expect(laserPath([{ x: 1, y: 2 }])).toBe("M1 2l0.01 0");
    expect(laserPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])).toBe(
      "M0 0Q10 0 10 5L10 10",
    );
  });

  it("stays lit, then fades out", () => {
    expect(laserOpacity(null, 99999)).toBe(1);
    expect(laserOpacity(0, LASER_HOLD_MS)).toBe(1);
    expect(laserOpacity(0, LASER_HOLD_MS + LASER_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(laserGone(0, LASER_HOLD_MS + LASER_FADE_MS)).toBe(true);
    expect(laserGone(null, 1e9)).toBe(false);
  });
});
