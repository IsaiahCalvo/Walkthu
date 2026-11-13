import { describe, expect, it } from "vitest";
import { strokeHitRegions } from "./stroke-transform-interaction";

describe("strokeHitRegions", () => {
  it("makes each text highlight band pickable across its whole area", () => {
    const points = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const regions = strokeHitRegions(
      {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#fde047",
        opacity: 0.4,
        widthPx: 1,
        textMarkup: {
          kind: "highlight",
          text: "Room 201",
          quads: [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.3, yPct: 0.1 },
              { xPct: 0.1, yPct: 0.12 },
              { xPct: 0.3, yPct: 0.12 },
            ],
          ],
        },
      },
      1000,
      500,
      1,
    );
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ index: 0, left: 100, top: 50, angleDeg: 0 });
    expect(regions[0]!.width).toBeCloseTo(200, 6);
    expect(regions[0]!.height).toBeCloseTo(10, 6);
  });

  it("creates disjoint targets for every centerline segment", () => {
    const regions = strokeHitRegions(
      {
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.2, yPct: 0.1 },
        ],
        geometry: {
          type: "centerline",
          segments: [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.2, yPct: 0.1 },
            ],
            [
              { xPct: 0.8, yPct: 0.8 },
              { xPct: 0.9, yPct: 0.8 },
            ],
          ],
        },
        color: "#000",
        opacity: 1,
        widthPx: 2,
      },
      100,
      100,
      1,
    );
    expect(regions).toHaveLength(2);
    expect(regions.map((region) => region.left)).toEqual([10, 80]);
  });

  it("includes every outline and hole edge without false bridges", () => {
    const square = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const regions = strokeHitRegions(
      {
        points: square,
        geometry: { type: "outline", polygons: [[square, square]] },
        color: "#000",
        opacity: 1,
        widthPx: 2,
      },
      100,
      100,
      1,
    );
    expect(regions).toHaveLength(8);
    expect(regions.map((region) => region.index)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });
});
