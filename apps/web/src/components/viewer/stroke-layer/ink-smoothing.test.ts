import { describe, expect, it } from "vitest";
import { smoothInkPixels, smoothInkPoints, smoothLiveStroke } from "./ink-smoothing";

type XY = { x: number; y: number };

function maxTurn(pts: ReadonlyArray<XY>): number {
  let max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    let t = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x)) * (180 / Math.PI);
    if (t > 180) t = 360 - t;
    max = Math.max(max, t);
  }
  return max;
}

// A quick finger circle: 22 samples at 60 a second.
const circle = Array.from({ length: 23 }, (_, i) => {
  const a = (i / 22) * 2 * Math.PI;
  return { x: 100 + 45 * Math.cos(a), y: 100 + 45 * Math.sin(a) };
});

describe("smoothInkPixels", () => {
  it("draws a quick circle as a curve, not a polygon of finger samples", () => {
    expect(maxTurn(circle)).toBeGreaterThan(16);
    const smooth = smoothInkPixels(circle);
    expect(maxTurn(smooth)).toBeLessThan(5);
    for (const p of smooth) expect(Math.abs(Math.hypot(p.x - 100, p.y - 100) - 45)).toBeLessThan(0.5);
  });

  it("passes through every sample, in order", () => {
    const smooth = smoothInkPixels(circle);
    let from = 0;
    for (const s of circle) {
      const at = smooth.findIndex((p, i) => i >= from && p.x === s.x && p.y === s.y);
      expect(at).toBeGreaterThanOrEqual(from);
      from = at + 1;
    }
  });

  it("keeps the sharp tips and straight legs of a zigzag", () => {
    const zig: XY[] = [];
    for (let t = 0; t < 3; t++) {
      for (let i = 0; i < 3; i++) zig.push({ x: t * 40 + (20 * i) / 3, y: (60 * i) / 3 });
      for (let i = 0; i < 3; i++) zig.push({ x: t * 40 + 20 + (20 * i) / 3, y: 60 - (60 * i) / 3 });
    }
    zig.push({ x: 120, y: 0 });
    const smooth = smoothInkPixels(zig);
    for (const p of smooth) {
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(p.y).toBeLessThanOrEqual(60 + 1e-9);
    }
    expect(smooth).toContainEqual({ x: 20, y: 60 });
  });

  it("leaves a straight run and a dot alone", () => {
    const line = Array.from({ length: 20 }, (_, i) => ({ x: i * 3, y: i * 1.5 }));
    expect(smoothInkPixels(line)).toHaveLength(20);
    expect(smoothInkPixels([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
  });
});

describe("smoothInkPoints", () => {
  it("keeps saved points on the page", () => {
    const edge = [
      { xPct: 0, yPct: 0.5 },
      { xPct: 0.001, yPct: 0.6 },
      { xPct: 0, yPct: 0.7 },
      { xPct: 0.002, yPct: 0.8 },
    ];
    for (const p of smoothInkPoints(edge, 600, 400)) {
      expect(p.xPct).toBeGreaterThanOrEqual(0);
      expect(p.xPct).toBeLessThanOrEqual(1);
    }
  });

  it("drops pointer samples that no longer line up with the points", () => {
    const stroke = {
      points: circle.map((p) => ({ xPct: p.x / 200, yPct: p.y / 200 })),
      penSamples: circle.map(() => ({})),
    };
    const out = smoothLiveStroke(stroke, 200, 200);
    expect(out.points.length).toBeGreaterThan(stroke.points.length);
    expect("penSamples" in out).toBe(false);
  });
});
