import { describe, it, expect } from "vitest";
import { pointsToSvgPath, segmentsToSvgPath } from "./stroke-path";

describe("pointsToSvgPath", () => {
  it("returns empty string for empty points array", () => {
    expect(pointsToSvgPath([], 100, 100)).toBe("");
  });

  it("returns empty string when page dimensions are non-positive", () => {
    expect(pointsToSvgPath([{ xPct: 0.5, yPct: 0.5 }], 0, 100)).toBe("");
    expect(pointsToSvgPath([{ xPct: 0.5, yPct: 0.5 }], 100, -1)).toBe("");
  });

  it("returns empty string when page dimensions are non-finite", () => {
    expect(
      pointsToSvgPath([{ xPct: 0.5, yPct: 0.5 }], NaN, 100),
    ).toBe("");
    expect(
      pointsToSvgPath([{ xPct: 0.5, yPct: 0.5 }], 100, Infinity),
    ).toBe("");
  });

  it("renders a single point as a tiny segment so stroke-linecap=round shows a dot", () => {
    expect(pointsToSvgPath([{ xPct: 0.5, yPct: 0.5 }], 100, 200)).toBe(
      "M 50 100 l 0.01 0",
    );
  });

  it("renders a straight line as M + L", () => {
    expect(
      pointsToSvgPath(
        [
          { xPct: 0, yPct: 0 },
          { xPct: 1, yPct: 1 },
        ],
        100,
        200,
      ),
    ).toBe("M 0 0 L 100 200");
  });

  it("renders a multi-point polyline", () => {
    expect(
      pointsToSvgPath(
        [
          { xPct: 0.1, yPct: 0.2 },
          { xPct: 0.3, yPct: 0.4 },
          { xPct: 0.5, yPct: 0.5 },
        ],
        100,
        100,
      ),
    ).toBe("M 10 20 L 30 40 L 50 50");
  });

  it("clamps out-of-range percent values to [0..1]", () => {
    expect(
      pointsToSvgPath(
        [
          { xPct: -1, yPct: 2 },
          { xPct: 1.5, yPct: -0.2 },
        ],
        100,
        100,
      ),
    ).toBe("M 0 100 L 100 0");
  });

  it("filters non-finite points", () => {
    expect(
      pointsToSvgPath(
        [
          { xPct: 0, yPct: 0 },
          { xPct: NaN, yPct: 0.5 },
          { xPct: 1, yPct: 1 },
        ],
        100,
        100,
      ),
    ).toBe("M 0 0 L 100 100");
  });
});

describe("segmentsToSvgPath", () => {
  it("renders disconnected fragments without joining the erased gap", () => {
    expect(
      segmentsToSvgPath(
        [
          [
            { xPct: 0.1, yPct: 0.5 },
            { xPct: 0.4, yPct: 0.5 },
          ],
          [
            { xPct: 0.6, yPct: 0.5 },
            { xPct: 0.9, yPct: 0.5 },
          ],
        ],
        100,
        100,
      ),
    ).toBe("M 10 50 L 40 50 M 60 50 L 90 50");
  });
});
