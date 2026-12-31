import { describe, expect, it } from "vitest";
import { HATCH_SPACING_PT, isHatchPattern } from "./hatch";
import { hatchSegments } from "./hatch-lines";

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

  it("draws level lines about every 6 pt, cut to the box, with the same gap at both edges", () => {
    const lines = hatchSegments(box, "horizontal", 600, 300);
    // 30 pt: five even gaps, so four lines.
    expect(HATCH_SPACING_PT).toBe(6);
    expect(lines.length).toBe(4);
    const tops = lines.map(([a]) => (a.yPct - 0.1) * 300).sort((a, b) => a - b);
    const clear = [tops[0]! - 0.375, ...tops.slice(1).map((y, i) => y - tops[i]! - 0.75), 30 - tops.at(-1)! - 0.375];
    for (const gap of clear) expect(gap).toBeCloseTo(clear[0]!, 3);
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

  it("leaves the border out of the gap, turns with the shape and runs into a cloud's bumps", () => {
    const thick = hatchSegments(box, "horizontal", 600, 300, { borderPt: 8 }).map(([a]) => (a.yPct - 0.1) * 300);
    const gap = thick[1]! - thick[0]! - 0.75;
    expect(thick[0]! - 0.375 - 4).toBeCloseTo(gap, 3);

    // The box a quarter round: its own level lines now run up the page.
    for (const [a, b] of hatchSegments(box, "horizontal", 600, 300, { turnDeg: 90 })) expect(a.xPct).toBeCloseTo(b.xPct, 5);

    const cloud = hatchSegments(box, "horizontal", 600, 300, { borderPt: 1, cloud: { kind: "rect" } });
    expect(Math.min(...cloud.map(([a]) => a.yPct))).toBeLessThan(0.1);
    expect(Math.min(...cloud.flat().map((p) => p.xPct))).toBeLessThan(0.1);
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
