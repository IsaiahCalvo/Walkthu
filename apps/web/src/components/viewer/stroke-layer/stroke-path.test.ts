import { describe, it, expect } from "vitest";
import { ellipseSvgPath, pointsToSvgPath, rectSvgPath, segmentsToSvgPath } from "./stroke-path";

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

describe("ellipseSvgPath", () => {
  // As shape-geometry.ts saves one: 32 pieces, first point again at the end.
  const ring = (turn = 0) =>
    Array.from({ length: 33 }, (_, index) => {
      const angle = (index / 32) * Math.PI * 2;
      const x = 100 * Math.cos(angle);
      const y = 40 * Math.sin(angle);
      return {
        xPct: (300 + x * Math.cos(turn) - y * Math.sin(turn)) / 1000,
        yPct: (300 + x * Math.sin(turn) + y * Math.cos(turn)) / 500,
      };
    });

  it("draws a whole ellipse as four curves, not as straight pieces", () => {
    const d = ellipseSvgPath([ring()], 1000, 500)!;
    expect(d).not.toContain("L");
    expect(d.match(/C/g)).toHaveLength(4);
    expect(d.startsWith("M 400 300 C 400 322.09 355.23 340 300 340")).toBe(true);
    expect(d.endsWith("400 300 Z")).toBe(true);
  });

  it("follows a turned ellipse", () => {
    const d = ellipseSvgPath([ring(Math.PI / 2)], 1000, 500)!;
    expect(d.startsWith("M 300 400 C")).toBe(true);
    expect(d).toContain("260 300");
  });

  it("leaves anything but a whole ellipse to its own points", () => {
    expect(ellipseSvgPath([ring().slice(0, 20)], 1000, 500)).toBeNull();
    expect(ellipseSvgPath([ring().slice(0, 25)], 1000, 500)).toBeNull();
    expect(ellipseSvgPath([ring().slice(0, 9), ring().slice(12)], 1000, 500)).toBeNull();
    expect(ellipseSvgPath([[]], 1000, 500)).toBeNull();
    expect(ellipseSvgPath([ring()], 0, 500)).toBeNull();
  });
});

describe("rectSvgPath", () => {
  const ring = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.5, yPct: 0.1 },
    { xPct: 0.5, yPct: 0.4 },
    { xPct: 0.1, yPct: 0.4 },
    { xPct: 0.1, yPct: 0.1 },
  ];

  it("joins the outline up at its first corner", () => {
    expect(rectSvgPath([ring], 100, 100)).toBe("M 10 10 L 50 10 L 50 40 L 10 40 L 10 10 Z");
  });

  it("draws nothing on a page with no size", () => {
    expect(rectSvgPath([ring], 0, 100)).toBe("");
  });
});
