import { describe, expect, it } from "vitest";
import {
  SHAPE_ANCHOR_COUNT,
  SHAPE_KINDS,
  SHAPE_TOOL_IDS,
  isShapeTool,
  shapeDraftPoints,
  shapeHitPolylinePct,
  shapeKindForTool,
  shapeStrokePayload,
  shapeSvgPath,
  strokeShapeKind,
  type ShapeKind,
} from "./shape-geometry";

const PAGE_W = 1000;
const PAGE_H = 500;

describe("shape-geometry tool mapping", () => {
  it("maps every tool id to a shape kind and back", () => {
    for (const toolId of SHAPE_TOOL_IDS) {
      expect(isShapeTool(toolId)).toBe(true);
      const kind = shapeKindForTool(toolId);
      expect(kind).not.toBeNull();
      expect(SHAPE_KINDS).toContain(kind);
    }
  });

  it("rejects non-shape tools", () => {
    expect(isShapeTool("pen")).toBe(false);
    expect(isShapeTool("select")).toBe(false);
    expect(shapeKindForTool("eraser")).toBeNull();
  });
});

describe("strokeShapeKind", () => {
  it("narrows a shape payload to its kind", () => {
    expect(
      strokeShapeKind({ points: [], color: "#000", opacity: 1, widthPx: 2, shape: { kind: "rect" } }),
    ).toBe("rect");
  });

  it("returns null for freehand, malformed, and non-object payloads", () => {
    expect(strokeShapeKind({ points: [], color: "#000", opacity: 1, widthPx: 2 })).toBeNull();
    expect(strokeShapeKind({ shape: { kind: "hexagon" } })).toBeNull();
    expect(strokeShapeKind(null)).toBeNull();
    expect(strokeShapeKind("nope")).toBeNull();
  });
});

describe("shapeDraftPoints", () => {
  it("rect/ellipse produce 4 normalized frame corners in tl,tr,br,bl order", () => {
    const pts = shapeDraftPoints({
      kind: "rect",
      startPct: { xPct: 0.2, yPct: 0.3 },
      endPct: { xPct: 0.6, yPct: 0.7 },
      constrain: false,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(pts).toHaveLength(4);
    expect(pts).toEqual([
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.6, yPct: 0.3 },
      { xPct: 0.6, yPct: 0.7 },
      { xPct: 0.2, yPct: 0.7 },
    ]);
  });

  it("normalizes an up-left drag into the same tl,tr,br,bl frame", () => {
    const pts = shapeDraftPoints({
      kind: "ellipse",
      startPct: { xPct: 0.6, yPct: 0.7 },
      endPct: { xPct: 0.2, yPct: 0.3 },
      constrain: false,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(pts).toEqual([
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.6, yPct: 0.3 },
      { xPct: 0.6, yPct: 0.7 },
      { xPct: 0.2, yPct: 0.7 },
    ]);
  });

  it("line/arrow produce exactly the 2 endpoints", () => {
    const pts = shapeDraftPoints({
      kind: "line",
      startPct: { xPct: 0.1, yPct: 0.1 },
      endPct: { xPct: 0.8, yPct: 0.4 },
      constrain: false,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(pts).toEqual([
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.8, yPct: 0.4 },
    ]);
  });

  it("Shift constrains rect to a pixel-space square grown from the origin", () => {
    // dx pixels = 0.4*1000 = 400, dy pixels = 0.2*500 = 100 → side = 400px.
    const pts = shapeDraftPoints({
      kind: "rect",
      startPct: { xPct: 0.1, yPct: 0.1 },
      endPct: { xPct: 0.5, yPct: 0.3 },
      constrain: true,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    // start px (100,50); square side 400px → end px (500,450).
    // frame min/max in px: x 100..500, y 50..450 → pct x 0.1..0.5, y 0.1..0.9
    expect(pts).toEqual([
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.9 },
      { xPct: 0.1, yPct: 0.9 },
    ]);
  });

  it("Shift snaps a line to the nearest 45° keeping pixel length", () => {
    // Near-horizontal drag snaps to 0°: endpoint stays on the start's y.
    const pts = shapeDraftPoints({
      kind: "line",
      startPct: { xPct: 0.2, yPct: 0.5 },
      endPct: { xPct: 0.7, yPct: 0.52 },
      constrain: true,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(pts[0]).toEqual({ xPct: 0.2, yPct: 0.5 });
    expect(pts[1]!.yPct).toBeCloseTo(0.5, 5);
    expect(pts[1]!.xPct).toBeGreaterThan(0.2);
  });

  it("clamps normalized anchors into [0,1]", () => {
    const pts = shapeDraftPoints({
      kind: "rect",
      startPct: { xPct: -0.5, yPct: 0.5 },
      endPct: { xPct: 1.5, yPct: 0.9 },
      constrain: false,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    for (const p of pts) {
      expect(p.xPct).toBeGreaterThanOrEqual(0);
      expect(p.xPct).toBeLessThanOrEqual(1);
      expect(p.yPct).toBeGreaterThanOrEqual(0);
      expect(p.yPct).toBeLessThanOrEqual(1);
    }
  });
});

describe("shapeSvgPath", () => {
  it("rect closes back to its first corner", () => {
    const d = shapeSvgPath({
      kind: "rect",
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.6 },
        { xPct: 0.1, yPct: 0.6 },
      ],
      pageW: 100,
      pageH: 100,
      widthPx: 2,
    });
    expect(d).toBe("M 10 20 L 50 20 L 50 60 L 10 60 Z");
  });

  it("line is a single M/L segment", () => {
    const d = shapeSvgPath({
      kind: "line",
      points: [
        { xPct: 0, yPct: 0 },
        { xPct: 1, yPct: 1 },
      ],
      pageW: 100,
      pageH: 100,
      widthPx: 2,
    });
    expect(d).toBe("M 0 0 L 100 100");
  });

  it("arrow appends a two-barb head after the shaft", () => {
    const d = shapeSvgPath({
      kind: "arrow",
      points: [
        { xPct: 0, yPct: 0.5 },
        { xPct: 1, yPct: 0.5 },
      ],
      pageW: 100,
      pageH: 100,
      widthPx: 2,
    });
    // Shaft then a head subpath.
    expect(d.startsWith("M 0 50 L 100 50 M ")).toBe(true);
    expect(d.split("M ").length).toBe(3);
  });

  it("ellipse renders four cubic arcs and closes", () => {
    const d = shapeSvgPath({
      kind: "ellipse",
      points: [
        { xPct: 0, yPct: 0 },
        { xPct: 1, yPct: 0 },
        { xPct: 1, yPct: 1 },
        { xPct: 0, yPct: 1 },
      ],
      pageW: 100,
      pageH: 100,
      widthPx: 2,
    });
    expect(d.startsWith("M ")).toBe(true);
    expect(d.match(/C /g)).toHaveLength(4);
    expect(d.endsWith("Z")).toBe(true);
  });

  it("returns empty string when anchors are missing or page invalid", () => {
    expect(
      shapeSvgPath({ kind: "rect", points: [{ xPct: 0, yPct: 0 }], pageW: 100, pageH: 100, widthPx: 2 }),
    ).toBe("");
    expect(
      shapeSvgPath({
        kind: "line",
        points: [
          { xPct: 0, yPct: 0 },
          { xPct: 1, yPct: 1 },
        ],
        pageW: 0,
        pageH: 100,
        widthPx: 2,
      }),
    ).toBe("");
  });
});

describe("shapeHitPolylinePct", () => {
  it("rect closes the polyline (5 points, last == first)", () => {
    const poly = shapeHitPolylinePct("rect", [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.5 },
      { xPct: 0.1, yPct: 0.5 },
    ]);
    expect(poly).toHaveLength(5);
    expect(poly[4]).toEqual(poly[0]);
  });

  it("line/arrow polyline is the two endpoints", () => {
    const poly = shapeHitPolylinePct("arrow", [
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.8, yPct: 0.8 },
    ]);
    expect(poly).toEqual([
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.8, yPct: 0.8 },
    ]);
  });

  it("ellipse samples a closed perimeter around the frame center", () => {
    const poly = shapeHitPolylinePct("ellipse", [
      { xPct: 0, yPct: 0.5 },
      { xPct: 1, yPct: 0.5 },
      { xPct: 1, yPct: 0.5 },
      { xPct: 0.5, yPct: 1 },
    ]);
    expect(poly.length).toBeGreaterThan(8);
    // Closed loop: first and last samples coincide.
    expect(poly[poly.length - 1]!.xPct).toBeCloseTo(poly[0]!.xPct, 6);
    expect(poly[poly.length - 1]!.yPct).toBeCloseTo(poly[0]!.yPct, 6);
  });

  it("returns available anchors when the point count is short", () => {
    const poly = shapeHitPolylinePct("rect", [{ xPct: 0.1, yPct: 0.1 }]);
    expect(poly).toEqual([{ xPct: 0.1, yPct: 0.1 }]);
  });
});

describe("shapeStrokePayload", () => {
  it("stamps the shape marker, opacity 1, and rounded anchors", () => {
    const payload = shapeStrokePayload({
      kind: "ellipse",
      points: [
        { xPct: 0.123456, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.6 },
        { xPct: 0.123456, yPct: 0.6 },
      ],
      style: { color: "#ef4444", widthPx: 4 },
    });
    expect(payload.shape).toEqual({ kind: "ellipse" });
    expect(payload.opacity).toBe(1);
    expect(payload.color).toBe("#ef4444");
    expect(payload.widthPx).toBe(4);
    expect(payload.points[0]!.xPct).toBe(0.1235);
    expect(payload.points).toHaveLength(SHAPE_ANCHOR_COUNT["ellipse" as ShapeKind]);
    expect(payload.outline).toBeUndefined();
  });
});
