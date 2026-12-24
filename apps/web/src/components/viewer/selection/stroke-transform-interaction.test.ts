import { Path2D, StrokeCap, StrokeJoin, createCanvas } from "@napi-rs/canvas";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { findHitAnnotationIdAtPoint } from "./stroke-transform-interaction";
import { strokeHitPaths } from "./stroke-hit-paths";

describe("strokeHitPaths", () => {
  it("makes each text highlight band pickable across its whole area", () => {
    const points = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const regions = strokeHitPaths(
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
    // A highlight reaches a hair past its words, as Survey draws it.
    const { fill, bounds } = regions[0]!;
    expect(fill).toBe("nonzero");
    for (const [edge, words, past] of [["left", 100, -1], ["top", 50, -1], ["right", 300, 1], ["bottom", 60, 1]] as const) {
      expect((bounds[edge] - words) * past).toBeGreaterThanOrEqual(-0.01);
      expect((bounds[edge] - words) * past).toBeLessThan(4);
    }
  });

  it("creates disjoint targets for every centerline segment", () => {
    const regions = strokeHitPaths(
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
    expect(regions).toHaveLength(1);
    expect(regions[0]?.d).toEqual("M 10 10 L 20 10 M 80 80 L 90 80");
  });

  it("includes every outline and hole edge without false bridges", () => {
    const square = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const regions = strokeHitPaths(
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
    expect(regions).toHaveLength(1);
    expect(regions[0]?.fill).toBe("evenodd");
    expect(regions[0]?.d.match(/M/g)).toHaveLength(2);
  });
});

describe("painted hit paths", () => {
  const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.1 }, { xPct: 0.5, yPct: 0.5 }];
  const ink: CanonicalAnnotationStroke = { points, color: "#000", opacity: 1, widthPx: 12 };

  beforeAll(() => {
    const canvas = createCanvas(1, 1).getContext("2d");
    const context = {
      lineWidth: 0,
      lineCap: "",
      lineJoin: "",
      isPointInPath: (path: Path2D, x: number, y: number, fill: CanvasFillRule) =>
        canvas.isPointInPath(path, x, y, fill),
      isPointInStroke(path: Path2D, x: number, y: number) {
        const rim = new Path2D(path).stroke({
          width: this.lineWidth,
          cap: this.lineCap === "round" ? StrokeCap.Round : StrokeCap.Butt,
          join: this.lineJoin === "round" ? StrokeJoin.Round : StrokeJoin.Bevel,
        });
        return canvas.isPointInPath(rim, x, y);
      },
    };
    vi.stubGlobal("Path2D", Path2D);
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterAll(() => vi.unstubAllGlobals());

  const pick = (stroke: CanonicalAnnotationStroke, x: number, y: number, pointerType = "mouse") =>
    findHitAnnotationIdAtPoint({
      annotations: [{ id: "mark", stroke }], x, y,
      pageWidth: 1000, pageHeight: 1000, screenToLocal: 1, pointerType,
    });

  it("rounds caps and joins and adds device slop to the actual width", () => {
    expect(pick(ink, 91, 100)).toBe("mark");
    expect(pick(ink, 507, 93)).toBe("mark");
    expect(pick(ink, 400, 110.5)).toBeNull();
    expect(pick(ink, 400, 111, "pen")).toBe("mark");
    expect(pick(ink, 400, 116, "pen")).toBeNull();
    expect(pick(ink, 400, 116, "touch")).toBe("mark");
  });

  it("hits a filled arrow wing and the expanded contour of pressure ink", () => {
    const line = { ...ink, points: points.slice(0, 2) };
    expect(pick(line, 490, 116)).toBeNull();
    expect(pick({ ...line, shape: { kind: "line", arrowheadStyle: "solidTriangle" } }, 490, 116)).toBe("mark");
    expect(pick({ ...line, penWidths: [4, 4] }, 300, 120)).toBe("mark");
  });

  it("picks cloud scallops and filled bodies while keeping hollow centers clear", () => {
    const ring = [...points, { xPct: 0.1, yPct: 0.5 }, points[0]!];
    const cloud: CanonicalAnnotationStroke = {
      ...ink, points: ring, widthPx: 2,
      geometry: { type: "centerline", segments: [ring] },
      lineStyle: "cloud", shape: { kind: "rect" },
    };
    const path = strokeHitPaths(cloud, 1000, 1000)[0]!;
    const curve = path.d.match(/C ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+)/);
    expect(curve).not.toBeNull();
    const crown = Array.from({ length: 440 }, (_, offset) => 80 + offset)
      .find((x) => pick(cloud, x, 93) === "mark");
    expect(crown).toBeDefined();
    expect(pick(cloud, 300, 300)).toBeNull();
    expect(pick({ ...cloud, shape: { kind: "rect", fillColor: "#ff0000" } }, 300, 300)).toBe("mark");
  });

  it("fills erased outlines with even-odd holes and a padded rim", () => {
    const rect = (a: number, b: number) => [
      { xPct: a, yPct: a }, { xPct: b, yPct: a },
      { xPct: b, yPct: b }, { xPct: a, yPct: b },
    ];
    const outline: CanonicalAnnotationStroke = {
      ...ink, points: rect(0.1, 0.5),
      geometry: { type: "outline", polygons: [[rect(0.1, 0.5), rect(0.2, 0.4)]] },
    };
    expect(pick(outline, 150, 150)).toBe("mark");
    expect(pick(outline, 300, 300)).toBeNull();
    expect(pick(outline, 202, 300)).toBe("mark");
    expect(pick(outline, 95, 300)).toBeNull();
  });

  it("hit-tests hollow rectangle edges and filled shapes accurately for Text Select click-through", () => {
    const hollowRect: CanonicalAnnotationStroke = {
      color: "#e6563d",
      opacity: 1,
      widthPx: 2,
      points: [
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.6, yPct: 0.2 },
        { xPct: 0.6, yPct: 0.5 },
        { xPct: 0.2, yPct: 0.5 },
        { xPct: 0.2, yPct: 0.2 },
      ],
      shape: { kind: "rect" },
    };
    const filledRect: CanonicalAnnotationStroke = {
      ...hollowRect,
      shape: { kind: "rect", fillColor: "#4a90e2", fillOpacity: 0.3 },
    };
    // Edge of hollow rectangle hits.
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-1", stroke: hollowRect }],
        x: 400,
        y: 200,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBe("rect-1");
    // Empty interior of hollow rectangle does not hit (lets PDF text inside remain selectable).
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-1", stroke: hollowRect }],
        x: 400,
        y: 350,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBeNull();
    // Interior of filled rectangle hits.
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-fill", stroke: filledRect }],
        x: 400,
        y: 350,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBe("rect-fill");
  });
});
