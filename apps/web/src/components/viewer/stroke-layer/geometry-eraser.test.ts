import { describe, expect, it } from "vitest";
import {
  MAX_FRAGMENTS_PER_STROKE,
  eraseStrokeGeometry,
  strokeHitByEraser,
  strokeToRibbonPolygon,
  type ErasableStrokeGeometry,
  type EraserCircle,
} from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

// A horizontal centerline across the middle of the page.
function horizontalStroke(widthPx = 4): ErasableStrokeGeometry {
  return {
    points: [
      { xPct: 0.1, yPct: 0.5 },
      { xPct: 0.9, yPct: 0.5 },
    ],
    widthPx,
  };
}

function ringBounds(ring: ReadonlyArray<StrokePoint>) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of ring) {
    minX = Math.min(minX, p.xPct);
    maxX = Math.max(maxX, p.xPct);
    minY = Math.min(minY, p.yPct);
    maxY = Math.max(maxY, p.yPct);
  }
  return { minX, maxX, minY, maxY };
}

describe("strokeToRibbonPolygon", () => {
  it("converts a straight segment into a closed constant-width ribbon", () => {
    const ribbon = strokeToRibbonPolygon(
      [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
      ],
      10,
    );
    expect(ribbon).not.toBeNull();
    const ring = ribbon![0]!;
    // Closed ring (first == last).
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    const ys = ring.map((p) => p[1]!);
    expect(Math.min(...ys)).toBeCloseTo(45, 6);
    expect(Math.max(...ys)).toBeCloseTo(55, 6);
  });

  it("renders a dot as a small circle polygon", () => {
    const ribbon = strokeToRibbonPolygon([{ x: 10, y: 10 }], 8);
    expect(ribbon).not.toBeNull();
    const ring = ribbon![0]!;
    expect(ring.length).toBeGreaterThan(10);
    for (const [x, y] of ring as Array<[number, number]>) {
      expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(4, 6);
    }
  });

  it("returns null for empty input", () => {
    expect(strokeToRibbonPolygon([], 4)).toBeNull();
  });
});

describe("strokeHitByEraser", () => {
  it("detects circles near the centerline inflated by half the width", () => {
    const stroke = horizontalStroke(10);
    // Directly on the line.
    expect(
      strokeHitByEraser(stroke, 1000, 1000, [{ x: 500, y: 500, r: 5 }]),
    ).toBe(true);
    // 12px above the line: r 5 + halfWidth 5 = reach 10 < 12 → miss.
    expect(
      strokeHitByEraser(stroke, 1000, 1000, [{ x: 500, y: 488, r: 5 }]),
    ).toBe(false);
    // Same spot with a larger radius → hit.
    expect(
      strokeHitByEraser(stroke, 1000, 1000, [{ x: 500, y: 488, r: 8 }]),
    ).toBe(true);
  });

  it("ignores unusable pages and empty circle lists", () => {
    const stroke = horizontalStroke();
    expect(strokeHitByEraser(stroke, 0, 100, [{ x: 1, y: 1, r: 5 }])).toBe(
      false,
    );
    expect(strokeHitByEraser(stroke, 100, 100, [])).toBe(false);
  });
});

describe("eraseStrokeGeometry", () => {
  it("returns changed:false when the eraser never touched the stroke", () => {
    const result = eraseStrokeGeometry(horizontalStroke(), 1000, 1000, [
      { x: 500, y: 100, r: 20 },
    ]);
    expect(result).toEqual({ changed: false });
  });

  it("splits a stroke into two fragments when erased through the middle", () => {
    const result = eraseStrokeGeometry(horizontalStroke(6), 1000, 1000, [
      { x: 500, y: 500, r: 40 },
    ]);
    expect(result.changed).toBe(true);
    if (!result.changed) return;
    expect(result.fragments.length).toBe(2);

    const bounds = result.fragments
      .map((fragment) => ringBounds(fragment.points))
      .sort((a, b) => a.minX - b.minX);
    // Left fragment ends before the eraser circle, right fragment starts
    // after it (circle spans x 460..540 → 0.46..0.54).
    expect(bounds[0]!.minX).toBeCloseTo(0.1, 2);
    expect(bounds[0]!.maxX).toBeLessThan(0.47);
    expect(bounds[1]!.minX).toBeGreaterThan(0.53);
    expect(bounds[1]!.maxX).toBeCloseTo(0.9, 2);

    // All coordinates re-normalized into percent space.
    for (const fragment of result.fragments) {
      expect(fragment.rings.length).toBeGreaterThan(0);
      for (const ring of fragment.rings) {
        for (const p of ring) {
          expect(p.xPct).toBeGreaterThanOrEqual(0);
          expect(p.xPct).toBeLessThanOrEqual(1);
          expect(p.yPct).toBeGreaterThanOrEqual(0);
          expect(p.yPct).toBeLessThanOrEqual(1);
        }
      }
      // Back-compat points array mirrors the outer ring.
      expect(fragment.points).toEqual(fragment.rings[0]);
    }
  });

  it("erases the whole stroke when the sweep covers it", () => {
    const result = eraseStrokeGeometry(horizontalStroke(4), 1000, 1000, [
      { x: 500, y: 500, r: 600 },
    ]);
    expect(result).toEqual({ changed: true, fragments: [] });
  });

  it("keeps circular bites round on non-square pages (pixel-space ops)", () => {
    // Page 4x wider than tall. A vertical stroke through the middle erased
    // with a 40px circle: the bite's height/width ratio in PIXELS must be
    // ~1 (a circle), which in percent space means x-extent = 4 * y-extent.
    const pageW = 2000;
    const pageH = 500;
    const stroke: ErasableStrokeGeometry = {
      points: [
        { xPct: 0.5, yPct: 0.05 },
        { xPct: 0.5, yPct: 0.95 },
      ],
      widthPx: 30,
    };
    const result = eraseStrokeGeometry(stroke, pageW, pageH, [
      { x: 1000, y: 250, r: 40 },
    ]);
    expect(result.changed).toBe(true);
    if (!result.changed) return;
    expect(result.fragments.length).toBe(2);
    const gaps = result.fragments
      .map((fragment) => ringBounds(fragment.points))
      .sort((a, b) => a.minY - b.minY);
    // Bottom edge of the top fragment and top edge of the bottom fragment
    // hug the eraser circle: 250±40 px → 0.42 / 0.58 in yPct.
    expect(gaps[0]!.maxY).toBeCloseTo((250 - 40) / pageH, 1);
    expect(gaps[1]!.minY).toBeCloseTo((250 + 40) / pageH, 1);
  });

  it("re-erases an outline stroke produced by a previous erase", () => {
    const first = eraseStrokeGeometry(horizontalStroke(6), 1000, 1000, [
      { x: 400, y: 500, r: 30 },
    ]);
    expect(first.changed).toBe(true);
    if (!first.changed) return;
    const [left] = first.fragments;
    expect(left).toBeDefined();

    const outlineStroke: ErasableStrokeGeometry = {
      points: left!.points,
      widthPx: 6,
      outlineRings: left!.rings,
    };
    const second = eraseStrokeGeometry(outlineStroke, 1000, 1000, [
      { x: 250, y: 500, r: 25 },
    ]);
    expect(second.changed).toBe(true);
    if (!second.changed) return;
    expect(second.fragments.length).toBe(2);
  });

  it("never hits outline rings with fewer than 3 usable points", () => {
    const dotless: ErasableStrokeGeometry = {
      points: [],
      widthPx: 4,
      outlineRings: [
        [
          { xPct: 0.5, yPct: 0.5 },
          { xPct: 0.5, yPct: 0.5 },
        ],
      ],
    };
    // outlineRings present but unusable (<3 distinct points per ring) —
    // pre-check must not hit, so nothing changes.
    expect(
      eraseStrokeGeometry(dotless, 1000, 1000, [{ x: 500, y: 500, r: 50 }]),
    ).toEqual({ changed: false });
  });

  it("caps fragments at MAX_FRAGMENTS_PER_STROKE, keeping the largest", () => {
    // Zigzag-style sweep: 74 disjoint bites sever the ribbon into 75
    // fragments — 74 ~2px slivers plus one big uncut middle span. The server
    // rejects >64 fragments per annotation, so the cap must kick in here and
    // must drop slivers, not the visible ink.
    const circles: EraserCircle[] = [];
    for (let x = 104; x <= 392; x += 8) circles.push({ x, y: 500, r: 3 });
    for (let x = 604; x <= 892; x += 8) circles.push({ x, y: 500, r: 3 });

    const result = eraseStrokeGeometry(horizontalStroke(4), 1000, 1000, circles);
    expect(result.changed).toBe(true);
    if (!result.changed) return;
    expect(result.fragments.length).toBe(MAX_FRAGMENTS_PER_STROKE);

    // The uncut middle span (x ≈ 0.395..0.601) is the largest fragment and
    // must survive the cap.
    const widths = result.fragments.map((fragment) => {
      const bounds = ringBounds(fragment.points);
      return bounds.maxX - bounds.minX;
    });
    expect(Math.max(...widths)).toBeGreaterThan(0.15);
  });

  it("ignores non-finite and non-positive eraser circles", () => {
    const result = eraseStrokeGeometry(horizontalStroke(), 1000, 1000, [
      { x: Number.NaN, y: 500, r: 40 },
      { x: 500, y: 500, r: 0 },
      { x: 500, y: 500, r: -3 },
    ]);
    expect(result).toEqual({ changed: false });
  });
});
