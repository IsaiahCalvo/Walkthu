import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  SPLINE_STEP,
  sampleSpline,
  sampleSplinePercent,
  splineCorners,
  splineStep,
} from "./poly-spline";
import { editablePoly, insertPolyPoint, movePolyPoint, nearestPolySide, polySideMidpoint, strokeWithPoly } from "./poly-edit";
import { pathDraftStroke } from "./path-tool";
import { curvedPolyline, restyledStroke } from "./shape-geometry";

const W = 1000;
const H = 500;
const corners = [
  { xPct: 0.1, yPct: 0.5 },
  { xPct: 0.3, yPct: 0.2 },
  { xPct: 0.5, yPct: 0.8 },
  { xPct: 0.7, yPct: 0.3 },
];

function curvedStroke(): AnnotationStroke {
  const stroke = pathDraftStroke({
    draft: { tool: "shape-polyline", points: corners },
    color: "#ff0000",
    widthPx: 2,
    curved: true,
    frame: { width: W, height: H },
  });
  if (!stroke) throw new Error("no stroke");
  return stroke;
}

describe("curved polyline", () => {
  it("passes through every corner, one per step", () => {
    const dense = sampleSpline([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }], 4);
    expect(dense).toHaveLength(9);
    expect(dense[0]).toEqual({ x: 0, y: 0 });
    expect(dense[4]).toEqual({ x: 10, y: 10 });
    expect(dense[8]).toEqual({ x: 20, y: 0 });
    // Between corners it bends, not cuts straight across.
    expect(dense[2]!.y).toBeGreaterThan(5);
  });

  it("draws two corners as a straight line", () => {
    const dense = sampleSpline([{ x: 0, y: 0 }, { x: 8, y: 4 }], 4);
    expect(dense.map((p) => p.y / p.x).slice(1)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });

  it("keeps saved corners exact in page fractions", () => {
    const dense = sampleSplinePercent(corners, SPLINE_STEP, W, H);
    expect(splineCorners(dense, SPLINE_STEP)).toEqual(corners);
  });

  it("saves the curve with its step, and the server rules accept it", () => {
    const stroke = curvedStroke();
    expect(stroke.shape).toEqual({ kind: "polyline", spline: { step: SPLINE_STEP } });
    expect(stroke.points).toHaveLength((corners.length - 1) * SPLINE_STEP + 1);
    expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    expect(splineStep(stroke.shape, stroke.points.length)).toBe(SPLINE_STEP);
  });

  it("saves a straight polyline when the switch is off or there are two corners", () => {
    const off = pathDraftStroke({ draft: { tool: "shape-polyline", points: corners }, color: "#000", widthPx: 2 });
    expect(off?.shape).toEqual({ kind: "polyline" });
    const two = pathDraftStroke({
      draft: { tool: "shape-polyline", points: corners.slice(0, 2) },
      color: "#000",
      widthPx: 2,
      curved: true,
    });
    expect(two?.shape).toEqual({ kind: "polyline" });
  });

  it("rejects a step that does not fit the points", () => {
    const stroke = curvedStroke();
    const points = stroke.points.slice(0, -1);
    expect(
      normalizeAnnotationStroke({ ...stroke, points, geometry: { type: "centerline", segments: [points] } }).ok,
    ).toBe(false);
    expect(normalizeAnnotationStroke({ ...stroke, shape: { kind: "polyline", spline: { step: 1 } } }).ok).toBe(false);
    expect(
      normalizeAnnotationStroke({ ...stroke, shape: { kind: "polygon", spline: { step: SPLINE_STEP } } }).ok,
    ).toBe(false);
  });

  it("edits the clicked corners and draws the curve again", () => {
    const stroke = curvedStroke();
    const poly = editablePoly(stroke, W, H)!;
    expect(poly.step).toBe(SPLINE_STEP);
    expect(poly.points).toHaveLength(corners.length);
    const moved = strokeWithPoly(stroke, movePolyPoint(poly, 1, { x: 300, y: 50 }), W, H)!;
    expect(moved.shape?.spline).toEqual({ step: SPLINE_STEP });
    expect(moved.points[SPLINE_STEP]).toEqual({ xPct: 0.3, yPct: 0.1 });
    expect(moved.points[0]).toEqual(corners[0]);
  });

  it("adds a corner on the curve, where the side's + sits", () => {
    const stroke = curvedStroke();
    const poly = editablePoly(stroke, W, H)!;
    const mid = polySideMidpoint(poly, 0);
    const onCurve = stroke.points[SPLINE_STEP / 2]!;
    expect(mid.x).toBeCloseTo(onCurve.xPct * W, 0);
    expect(mid.y).toBeCloseTo(onCurve.yPct * H, 0);
    const added = insertPolyPoint(poly, 0, 0.5)!;
    expect(added.points).toHaveLength(corners.length + 1);
    expect(added.points[1]!.x).toBeCloseTo(mid.x, 6);
    const hit = nearestPolySide(poly, mid, 4);
    expect(hit?.side).toBe(0);
  });

  it("turns a saved polyline curved and back", () => {
    const straight = pathDraftStroke({ draft: { tool: "shape-polyline", points: corners }, color: "#000", widthPx: 2 })!;
    const curved = curvedPolyline(straight, true, { width: W, height: H })!;
    expect(curved.shape?.spline).toEqual({ step: SPLINE_STEP });
    const back = restyledStroke(curved, { curved: false });
    expect(back.points).toEqual(corners);
    expect(back.shape).toEqual({ kind: "polyline" });
    expect(curvedPolyline(straight, false)).toBeNull();
  });
});
