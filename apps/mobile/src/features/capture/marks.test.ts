import { describe, expect, it } from "vitest";
import { eraserHitTest, finishEraserPath, hitMark, makeStroke, markPoint } from "./marks";

describe("native mark geometry", () => {
  it("stores normalized points in the same stroke and geometry fields", () => {
    const points = [markPoint(-0.1, 0.2), markPoint(0.5, 1.2)];
    expect(makeStroke("pen", points)).toMatchObject({
      points: [{ xPct: 0, yPct: 0.2 }, { xPct: 0.5, yPct: 1 }],
      geometry: { type: "centerline", segments: [points] },
      color: "#ff0000", widthPx: 4, opacity: 1,
    });
  });

  it.each([240, 320, 390, 768, 1400])("stores a visible leader on either side of a %ipx page", (width) => {
    for (const x of [0, 0.1, 0.5, 0.51, 0.7, 0.8, 0.99, 1]) {
      const tip = markPoint(x, 0.5);
      const stroke = makeStroke("callout", [tip, tip], "Door", width);
      const [ring, leader] = stroke.geometry!.segments;
      expect(leader![0]).toEqual(tip);
      const left = ring![0]!.xPct;
      const right = ring![1]!.xPct;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(1);
      expect(Math.max(left - x, x - right)).toBeCloseTo(0.08);
      expect(leader![2]!.xPct).toBe(x < left ? left : right);
    }
  });

  it.each([240, 320, 390, 768, 1400])("keeps dragged leaders outside a clamped %ipx frame before web rendering", (width) => {
    for (const [x, y, endX, endY] of [
      [0.8, 0.5, 0.92, 0.47], [0.8, 0.5, 0.803, 0.497], [0.8, 0.5, 0.797, 0.497],
      [0.8, 0.5, 0.92, 0.44], [0.8, 0.63, 0.92, 0.57], [0.99, 1, 1, 0.995], [0.05, 0.5, 0, 0.47],
    ] as const) {
      const tip = markPoint(x, y);
      const stroke = makeStroke("callout", [tip, markPoint(endX, endY)], "Door", width);
      const [ring, leader] = stroke.geometry!.segments;
      expect(ring).toEqual(stroke.points);
      const left = ring![0]!.xPct, right = ring![1]!.xPct;
      expect(leader![0]).toEqual(tip);
      expect(Math.max(left - x, x - right)).toBeCloseTo(0.08);
      expect(Math.max(left - leader![1]!.xPct, leader![1]!.xPct - right)).toBeCloseTo(0.04);
      expect(leader![2]!.xPct).toBe(x < left ? left : right);
      expect(ring!.every((p) => p.xPct >= 0 && p.xPct <= 1 && p.yPct >= 0 && p.yPct <= 1)).toBe(true);
    }
  });

  it.each([[240, 0.58], [0, 0.82]])("keeps a rounded left edge off the leader tip at width %i", (width, x) => {
    const tip = markPoint(x, 0.5);
    const stroke = makeStroke("callout", [tip, markPoint(1, 0.47)], "Door", width);
    expect(stroke.geometry!.segments[1]![0]).toEqual(tip);
    expect(x - stroke.points[1]!.xPct).toBeCloseTo(0.08);
  });

  it("keeps the requested drag position when the frame misses the tip on either axis", () => {
    const tip = markPoint(0.8, 0.5);
    for (const [endX, endY, left, top] of [
      [0.92, 0.2, 0.625, 0.2], [0.92, 0.7, 0.625, 0.7],
      [0.2, 0.47, 0.2, 0.47], [0.9, 0.99, 0.625, 0.94],
    ] as const) {
      const stroke = makeStroke("callout", [tip, markPoint(endX, endY)], "Door", 320);
      expect(stroke.points[0]).toEqual(markPoint(left, top));
      expect(stroke.points[2]).toEqual(markPoint(left + 0.375, top + 0.06));
    }
  });

  it("erases near a segment even far from its endpoints", () => {
    const line = makeStroke("line", [markPoint(0, 0.5), markPoint(1, 0.5)]);
    expect(hitMark(line, markPoint(0.5, 0.51), 1000, 1000)).toBe(true);
    expect(hitMark(line, markPoint(0.5, 0.55), 1000, 1000)).toBe(false);
  });

  it("erases across the full swipe even when no pointer sample lands near the mark", () => {
    const line = makeStroke("line", [markPoint(0.2, 0.5), markPoint(0.8, 0.5)]);
    const swipe = [markPoint(0.5, 0.45), markPoint(0.5, 0.55)];
    expect(swipe.some((point) => hitMark(line, point, 1000, 1000))).toBe(false);
    expect(eraserHitTest(swipe, 1000, 1000)(line)).toBe(true);
    expect(eraserHitTest(swipe.slice().reverse(), 1000, 1000)(line)).toBe(true);
  });

  it("ends a fast swipe at pointer up even if there were no move events", () => {
    const down = markPoint(0.5, 0.4);
    const up = markPoint(0.5, 0.6);
    const line = makeStroke("line", [markPoint(0, 0.5), markPoint(1, 0.5)]);
    expect(eraserHitTest(finishEraserPath([down], up), 1000, 1000)(line)).toBe(true);
  });

  it("ignores invalid, duplicate and over-limit eraser releases", () => {
    const down = markPoint(0.2, 0.5);
    const up = markPoint(0.8, 0.5);
    expect(finishEraserPath([], up)).toEqual([]);
    expect(finishEraserPath([down], null)).toEqual([down]);
    expect(finishEraserPath([down], { ...down })).toEqual([down]);
    const path = Array.from({ length: 2000 }, () => down);
    expect(finishEraserPath(path.slice(1), up)).toHaveLength(2000);
    expect(finishEraserPath(path, up)).toBe(path);
  });

  it("keeps the 12 point eraser radius on a zoomed, non-square plan", () => {
    const line = makeStroke("line", [markPoint(0.25, 0.3), markPoint(0.25, 0.7)]);
    const swipe = [markPoint(0.26, 0.1), markPoint(0.26, 0.9)];
    expect(eraserHitTest(swipe, 1000, 500)(line)).toBe(true);
    expect(eraserHitTest(swipe, 2000, 1000)(line)).toBe(false);
  });

  it("checks each leg without cutting across a turn or joining separate mark segments", () => {
    const mark = makeStroke("pen", [markPoint(0.5, 0.5)]);
    const turn = [markPoint(0.1, 0.1), markPoint(0.9, 0.1), markPoint(0.9, 0.9)];
    expect(eraserHitTest(turn, 1000, 1000)(mark)).toBe(false);
    expect(eraserHitTest([...turn, markPoint(0.1, 0.1)], 1000, 1000)(mark)).toBe(true);
    mark.geometry!.segments = [[turn[0]!], [turn[2]!]];
    expect(eraserHitTest([markPoint(0.45, 0.5), markPoint(0.55, 0.5)], 1000, 1000)(mark)).toBe(false);
  });

  it("handles an empty swipe, a tap and duplicate pointer samples", () => {
    const dot = markPoint(0.5, 0.5);
    const mark = makeStroke("pen", [dot, dot]);
    expect(eraserHitTest([], 1000, 1000)(mark)).toBe(false);
    expect(eraserHitTest([dot], 1000, 1000)(mark)).toBe(true);
    expect(eraserHitTest([dot, dot], 1000, 1000)(mark)).toBe(true);
    expect(eraserHitTest([markPoint(0.51, 0.51)], 1000, 1000)(mark)).toBe(false);
  });
});
