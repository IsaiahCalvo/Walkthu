import { describe, expect, it } from "vitest";
import { HATCH_SPACING_PT, hatchSegments, isHatchPattern } from "./hatch";

// A 60 x 30 pt box on a 600 x 300 pt page.
const box = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.2, yPct: 0.1 },
  { xPct: 0.2, yPct: 0.2 },
  { xPct: 0.1, yPct: 0.2 },
  { xPct: 0.1, yPct: 0.1 },
];

describe("hatch", () => {
  it("knows its patterns", () => {
    expect(isHatchPattern("crosshatch")).toBe(true);
    expect(isHatchPattern("dots")).toBe(false);
  });

  it("draws level lines every 6 pt, cut to the box", () => {
    const lines = hatchSegments(box, "horizontal", 600, 300);
    // From the middle: -12, -6, 0, 6, 12 pt.
    expect(HATCH_SPACING_PT).toBe(6);
    expect(lines.length).toBe(5);
    for (const [a, b] of lines) {
      expect(a.yPct).toBeCloseTo(b.yPct);
      expect(Math.min(a.xPct, b.xPct)).toBeCloseTo(0.1);
      expect(Math.max(a.xPct, b.xPct)).toBeCloseTo(0.2);
    }
  });

  it("keeps diagonal lines inside the box and crosses them for crosshatch", () => {
    const one = hatchSegments(box, "diagonal", 600, 300);
    const two = hatchSegments(box, "crosshatch", 600, 300);
    expect(one.length).toBeGreaterThan(0);
    expect(two.length).toBe(one.length * 2);
    for (const [a, b] of two) {
      for (const p of [a, b]) {
        expect(p.xPct).toBeGreaterThanOrEqual(0.1 - 1e-6);
        expect(p.xPct).toBeLessThanOrEqual(0.2 + 1e-6);
        expect(p.yPct).toBeGreaterThanOrEqual(0.1 - 1e-6);
        expect(p.yPct).toBeLessThanOrEqual(0.2 + 1e-6);
      }
    }
  });

  it("cuts lines at a dent in a polygon", () => {
    // A U shape: a level line through the arms gives two pieces.
    const u = [
      { xPct: 0, yPct: 0 },
      { xPct: 0.1, yPct: 0 },
      { xPct: 0.1, yPct: 0.3 },
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.2, yPct: 0 },
      { xPct: 0.3, yPct: 0 },
      { xPct: 0.3, yPct: 0.5 },
      { xPct: 0, yPct: 0.5 },
    ];
    const lines = hatchSegments(u, "horizontal", 100, 100);
    const byY = new Map<number, number>();
    for (const [a] of lines) byY.set(a.yPct, (byY.get(a.yPct) ?? 0) + 1);
    const arms = [...byY].filter(([y]) => y < 0.3);
    const base = [...byY].filter(([y]) => y > 0.3);
    expect(arms.length).toBeGreaterThan(0);
    expect(arms.every(([, n]) => n === 2)).toBe(true);
    expect(base.every(([, n]) => n === 1)).toBe(true);
  });

  it("returns nothing it cannot draw", () => {
    expect(hatchSegments(box.slice(0, 2), "grid", 600, 300)).toEqual([]);
    expect(hatchSegments(box, "grid", 0, 300)).toEqual([]);
  });
});
