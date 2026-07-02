import { describe, it, expect } from "vitest";
import {
  flattenCatmullRom,
  outlineToSvgPath,
  pointsToSmoothSvgPath,
  pointsToSvgPath,
} from "./stroke-path";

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

describe("pointsToSmoothSvgPath", () => {
  it("matches the plain renderer for dots and two-point lines", () => {
    expect(pointsToSmoothSvgPath([{ xPct: 0.5, yPct: 0.5 }], 100, 200)).toBe(
      "M 50 100 l 0.01 0",
    );
    expect(
      pointsToSmoothSvgPath(
        [
          { xPct: 0, yPct: 0 },
          { xPct: 1, yPct: 1 },
        ],
        100,
        200,
      ),
    ).toBe("M 0 0 L 100 200");
  });

  it("emits cubic segments that start and end on the input points", () => {
    const d = pointsToSmoothSvgPath(
      [
        { xPct: 0, yPct: 0 },
        { xPct: 0.5, yPct: 0.6 },
        { xPct: 1, yPct: 0.2 },
      ],
      100,
      100,
    );
    expect(d.startsWith("M 0 0 C ")).toBe(true);
    // Catmull-Rom interpolates every input point: the middle and last input
    // points appear as segment endpoints.
    expect(d).toContain(" 50 60 ");
    expect(d.endsWith(" 100 20")).toBe(true);
    expect((d.match(/C /g) ?? []).length).toBe(2);
  });

  it("returns empty string for bad input like the plain renderer", () => {
    expect(pointsToSmoothSvgPath([], 100, 100)).toBe("");
    expect(pointsToSmoothSvgPath([{ xPct: 0.5, yPct: 0.5 }], 0, 100)).toBe("");
  });
});

describe("flattenCatmullRom", () => {
  it("passes short polylines through untouched", () => {
    const two = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(flattenCatmullRom(two)).toEqual(two);
  });

  it("densifies the curve and keeps the endpoints", () => {
    const input = [
      { x: 0, y: 0 },
      { x: 50, y: 40 },
      { x: 100, y: 0 },
    ];
    const out = flattenCatmullRom(input, 2);
    expect(out.length).toBeGreaterThan(input.length);
    expect(out[0]).toEqual(input[0]);
    expect(out[out.length - 1]!.x).toBeCloseTo(100, 6);
    expect(out[out.length - 1]!.y).toBeCloseTo(0, 6);
    // The curve interpolates the middle input point.
    expect(
      out.some((p) => Math.hypot(p.x - 50, p.y - 40) < 1e-6),
    ).toBe(true);
    // Segments respect the max length budget (with float slack).
    for (let i = 1; i < out.length; i++) {
      const a = out[i - 1]!;
      const b = out[i]!;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(2.6);
    }
  });
});

describe("outlineToSvgPath", () => {
  const outer = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.5, yPct: 0.1 },
    { xPct: 0.5, yPct: 0.5 },
    { xPct: 0.1, yPct: 0.5 },
  ];
  const hole = [
    { xPct: 0.2, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.3 },
  ];

  it("renders one closed subpath per ring", () => {
    const d = outlineToSvgPath([outer, hole], 100, 100);
    expect(d).toBe(
      "M 10 10 L 50 10 L 50 50 L 10 50 Z M 20 20 L 30 20 L 30 30 Z",
    );
  });

  it("skips degenerate rings and returns empty for unusable input", () => {
    expect(
      outlineToSvgPath([[{ xPct: 0.1, yPct: 0.1 }]], 100, 100),
    ).toBe("");
    expect(outlineToSvgPath([], 100, 100)).toBe("");
    expect(outlineToSvgPath([outer], 0, 100)).toBe("");
  });
});
