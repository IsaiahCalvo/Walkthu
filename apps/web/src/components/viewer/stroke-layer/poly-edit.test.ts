import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  canRemovePolyPoint,
  editablePoly,
  insertPolyPoint,
  movePolyPoint,
  nearestPolySide,
  removePolyPoint,
  strokeWithPoly,
} from "./poly-edit";

const W = 1000;
const H = 500;

function polygonStroke(): AnnotationStroke {
  const ring = [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.5, yPct: 0.2 },
    { xPct: 0.5, yPct: 0.6 },
    { xPct: 0.1, yPct: 0.6 },
    { xPct: 0.1, yPct: 0.2 },
  ];
  return {
    points: ring,
    geometry: { type: "centerline", segments: [ring] },
    color: "#ff0000",
    opacity: 1,
    widthPx: 2,
    shape: { kind: "polygon" },
  } as AnnotationStroke;
}

describe("poly-edit", () => {
  it("reads a polygon's corners without the closing repeat", () => {
    const poly = editablePoly(polygonStroke(), W, H)!;
    expect(poly.kind).toBe("polygon");
    expect(poly.points).toEqual([
      { x: 100, y: 100 },
      { x: 500, y: 100 },
      { x: 500, y: 300 },
      { x: 100, y: 300 },
    ]);
  });

  it("ignores other shapes and erased outlines", () => {
    expect(editablePoly({ ...polygonStroke(), shape: { kind: "rect" } } as AnnotationStroke, W, H)).toBeNull();
    expect(
      editablePoly(
        { ...polygonStroke(), geometry: { type: "outline", polygons: [[polygonStroke().points]] } } as AnnotationStroke,
        W,
        H,
      ),
    ).toBeNull();
  });

  it("moves a corner and saves a closed ring", () => {
    const stroke = polygonStroke();
    const moved = movePolyPoint(editablePoly(stroke, W, H)!, 2, { x: 700, y: 400 });
    const next = strokeWithPoly(stroke, moved, W, H)!;
    expect(next.geometry).toEqual({
      type: "centerline",
      segments: [[
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.2 },
        { xPct: 0.7, yPct: 0.8 },
        { xPct: 0.1, yPct: 0.6 },
        { xPct: 0.1, yPct: 0.2 },
      ]],
    });
    expect(next.points).toEqual((next.geometry as { segments: unknown[] }).segments[0]);
  });

  it("adds a corner on the closing side and finds sides near a point", () => {
    const poly = editablePoly(polygonStroke(), W, H)!;
    expect(nearestPolySide(poly, { x: 104, y: 200 }, 8)).toEqual({ side: 3, t: 0.5 });
    expect(nearestPolySide(poly, { x: 300, y: 200 }, 8)).toBeNull();
    expect(nearestPolySide(poly, { x: 100, y: 100 }, 8)).toBeNull();
    const added = insertPolyPoint(poly, 3, 0.5)!;
    expect(added.points).toHaveLength(5);
    expect(added.points[4]).toEqual({ x: 100, y: 200 });
  });

  it("keeps a polygon at three corners and a polyline at two", () => {
    let poly = editablePoly(polygonStroke(), W, H)!;
    poly = removePolyPoint(poly, 0)!;
    expect(poly.points).toHaveLength(3);
    expect(canRemovePolyPoint(poly)).toBe(false);
    expect(removePolyPoint(poly, 0)).toBeNull();
    const line = { kind: "polyline" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };
    expect(removePolyPoint(line, 1)).toBeNull();
    expect(insertPolyPoint(line, 1, 0.5)).toBeNull();
    expect(insertPolyPoint(line, 0, 0.5)!.points[1]).toEqual({ x: 5, y: 0 });
  });

  it("refuses a polygon with no area", () => {
    const stroke = polygonStroke();
    const flat = { kind: "polygon" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }] };
    expect(strokeWithPoly(stroke, flat, W, H)).toBeNull();
  });
});
