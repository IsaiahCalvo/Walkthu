import { describe, expect, it } from "vitest";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { flipMarks } from "./flip-marks";

const line = (x1: number, y1: number, x2: number, y2: number, extra: object = {}) => {
  const points = [{ xPct: x1, yPct: y1 }, { xPct: x2, yPct: y2 }];
  return {
    stroke: {
      color: "#ff0000", opacity: 1, widthPx: 2, points, shape: { kind: "line" },
      geometry: { type: "centerline", segments: [points] }, ...extra,
    } as unknown as CanonicalAnnotationStroke,
  };
};
const ends = (stroke: CanonicalAnnotationStroke) => stroke.points.map(({ xPct, yPct }) => [+xPct.toFixed(4), +yPct.toFixed(4)]);

describe("Flip on the mark menu", () => {
  it("mirrors a mark left to right in its own box", () => {
    const [flipped] = flipMarks([line(0.1, 0.2, 0.3, 0.4)], "horizontal", 1000, 1000);
    expect(ends(flipped.stroke)).toEqual([[0.3, 0.2], [0.1, 0.4]]);
  });

  it("mirrors a pick as one piece, top to bottom", () => {
    const flipped = flipMarks([line(0.1, 0.1, 0.2, 0.2), line(0.4, 0.5, 0.5, 0.5)], "vertical", 1000, 1000);
    expect(flipped.map(({ stroke }) => ends(stroke))).toEqual([
      [[0.1, 0.5], [0.2, 0.4]],
      [[0.4, 0.1], [0.5, 0.1]],
    ]);
  });

  it("leaves a locked mark where it is", () => {
    expect(flipMarks([line(0.1, 0.2, 0.3, 0.4, { locked: true })], "horizontal", 1000, 1000)).toEqual([]);
  });
});
