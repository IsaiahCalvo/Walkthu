import { describe, expect, it } from "vitest";
import { hitMark, makeStroke, markPoint } from "./marks";

describe("native mark geometry", () => {
  it("stores normalized points in the same stroke and geometry fields", () => {
    const points = [markPoint(-0.1, 0.2), markPoint(0.5, 1.2)];
    expect(makeStroke("pen", points)).toMatchObject({
      points: [{ xPct: 0, yPct: 0.2 }, { xPct: 0.5, yPct: 1 }],
      geometry: { type: "centerline", segments: [points] },
      color: "#ba4f2c", widthPx: 3, opacity: 1,
    });
  });

  it("erases near a segment even far from its endpoints", () => {
    const line = makeStroke("line", [markPoint(0, 0.5), markPoint(1, 0.5)]);
    expect(hitMark(line, markPoint(0.5, 0.51), 1000, 1000)).toBe(true);
    expect(hitMark(line, markPoint(0.5, 0.55), 1000, 1000)).toBe(false);
  });
});
