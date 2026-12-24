import { describe, expect, it } from "vitest";
import { MAX_MARK_POINTS, markPointsOnPage, pathThroughPoints, placeMarkPoints, pointKind, validMarkPoints } from "./imported-mark-points";
import { stretchedMark } from "./imported-mark-shape";

const triangle = [{ x: 100, y: 100 }, { x: 140, y: 100 }, { x: 120, y: 140 }];

describe("the points of a PDF's own line, polyline or polygon", () => {
  it("knows which marks have points to drag", () => {
    expect(["Line", "PolyLine", "Polygon", "Ink", "Square"].map(pointKind)).toEqual(["line", "polyline", "polygon", null, null]);
  });

  it("takes saved points only as pairs of parts of the box", () => {
    expect(validMarkPoints([0, 0, 1, 1])).toBe(true);
    for (const bad of [[0, 0], [0, 0, 1], [0, 0, 1.1, 1], [0, 0, "1", 1], null, Array(MAX_MARK_POINTS * 2 + 2).fill(0)]) {
      expect(validMarkPoints(bad)).toBe(false);
    }
  });

  it("puts a tight box round the points, and reads the same points back", () => {
    const placed = placeMarkPoints("polygon", triangle, 400, 400)!;
    expect(placed).toEqual({ left: 100, top: 100, width: 40, height: 40, rotation: 0, points: [0, 0, 1, 0, 0.5, 1] });
    const { points, ...box } = placed;
    expect(markPointsOnPage({ ...box, subtype: "Polygon", style: { points } }, [])).toEqual({ kind: "polygon", points: triangle });
  });

  it("turns and stretches the points with the box", () => {
    const mark = { left: 100, top: 100, width: 40, height: 40, rotation: 90, subtype: "PolyLine", style: { points: [0, 0, 1, 0] } };
    const read = markPointsOnPage(mark, [])!.points.map(({ x, y }) => [Math.round(x), Math.round(y)]);
    expect(read).toEqual([[140, 100], [140, 140]]);
    const wide = stretchedMark({ ...mark, rotation: 0, width: 80, metadata: {} } as unknown as Parameters<typeof stretchedMark>[0]);
    expect(wide.paths).toEqual([[{ x: 0, y: 0 }, { x: 80, y: 0 }]]);
  });

  it("gives a flat line a box, bends it through its middle point, and stays on the page", () => {
    const flat = placeMarkPoints("line", [{ x: 10, y: 50 }, { x: 90, y: 50 }], 400, 400)!;
    expect(flat).toMatchObject({ left: 10, top: 44, width: 80, height: 12, points: [0, 0.5, 1, 0.5] });
    const bent = pathThroughPoints("line", [{ x: 0, y: 0 }, { x: 50, y: 30 }, { x: 100, y: 0 }]);
    expect(bent.length).toBeGreaterThan(10);
    expect(Math.max(...bent.map((point) => point.y))).toBeCloseTo(30, 0);
    expect(placeMarkPoints("line", [{ x: -5, y: 50 }, { x: 90, y: 50 }], 400, 400)).toBeNull();
    expect(placeMarkPoints("polygon", triangle.slice(1), 400, 400)).toBeNull();
  });
});
