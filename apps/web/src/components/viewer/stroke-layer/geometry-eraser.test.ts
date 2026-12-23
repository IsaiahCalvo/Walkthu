import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  canonicalGeometry,
  eraseStrokeGeometry,
  outlineGeometryToSvgPath,
  strokeSegments,
  type StrokeGeometry,
} from "./geometry-eraser";

const base: AnnotationStroke = {
  points: [
    { xPct: 0.1, yPct: 0.5 },
    { xPct: 0.9, yPct: 0.5 },
  ],
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};

function erase(
  stroke: AnnotationStroke | StrokeGeometry = base,
  points = [{ xPct: 0.5, yPct: 0.5 }],
) {
  return eraseStrokeGeometry({
    stroke,
    eraserPoints: points,
    pageWidth: 100,
    pageHeight: 100,
    eraserRadiusPx: 10,
    screenToPageScale: 1,
  });
}

describe("eraseStrokeGeometry", () => {
  it("cookie-cuts a saved stroke into bounded outline polygons", () => {
    const result = erase();
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.geometry.type).toBe("outline");
    if (result.geometry.geometry.type !== "outline") return;
    expect(result.geometry.geometry.polygons).toHaveLength(2);
    expect(result.geometry.points).toEqual(
      result.geometry.geometry.polygons[0]?.[0],
    );
    expect(result.geometry).toMatchObject({
      color: base.color,
      opacity: base.opacity,
      widthPx: base.widthPx,
    });
  });

  it("clears shape metadata when partial erase fragments its geometry", () => {
    const result = erase({ ...base, shape: { kind: "line" } });
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.shape).toBeUndefined();
  });

  it("fully deletes a stroke covered by the eraser", () => {
    const result = erase({ ...base, points: [{ xPct: 0.5, yPct: 0.5 }] }, [
      { xPct: 0.5, yPct: 0.5 },
    ]);
    expect(result).toEqual({ kind: "deleted" });
  });

  it("partially erases edge-touching ink without rejecting off-page caps", () => {
    const result = erase(
      {
        ...base,
        points: [
          { xPct: 0, yPct: 0.1 },
          { xPct: 0, yPct: 0.9 },
        ],
      },
      [{ xPct: 0, yPct: 0.5 }],
    );

    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(
      result.geometry.geometry.type === "outline" &&
        result.geometry.geometry.polygons
          .flat(2)
          .every(
            (point) =>
              point.xPct >= 0 &&
              point.xPct <= 1 &&
              point.yPct >= 0 &&
              point.yPct <= 1,
          ),
    ).toBe(true);
  });

  it("sweeps continuously between sparse pointer samples", () => {
    const result = erase(base, [
      { xPct: 0.45, yPct: 0.2 },
      { xPct: 0.45, yPct: 0.8 },
    ]);
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.geometry.type).toBe("outline");
  });

  it("preserves existing fragments and is idempotent on safe retry", () => {
    const first = erase();
    expect(first.kind).toBe("updated");
    if (first.kind !== "updated") return;
    const second = erase(first.geometry);
    expect(second).toEqual({ kind: "unchanged" });
  });

  it("handles overlapping eraser samples without duplicate fragments", () => {
    const result = erase(base, [
      { xPct: 0.45, yPct: 0.5 },
      { xPct: 0.5, yPct: 0.5 },
      { xPct: 0.55, yPct: 0.5 },
    ]);
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.geometry.type).toBe("outline");
  });

  it("opens a closed ring without reconnecting the erased gap", () => {
    const ring: AnnotationStroke = {
      ...base,
      points: [
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.8, yPct: 0.2 },
        { xPct: 0.8, yPct: 0.8 },
        { xPct: 0.2, yPct: 0.8 },
        { xPct: 0.2, yPct: 0.2 },
      ],
    };
    const result = erase(ring, [{ xPct: 0.5, yPct: 0.2 }]);
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.geometry.type).toBe("outline");
  });

  it("handles duplicate degenerate points without non-finite output", () => {
    const result = erase({
      ...base,
      points: [
        { xPct: 0.1, yPct: 0.5 },
        { xPct: 0.1, yPct: 0.5 },
        { xPct: 0.9, yPct: 0.5 },
      ],
    });
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(
      result.geometry.geometry.type === "outline" &&
        result.geometry.geometry.polygons
          .flat(2)
          .every((point) => Number.isFinite(point.xPct + point.yPct)),
    ).toBe(true);
  });

  it("keeps proportional geometry on non-square pages and zoom", () => {
    const result = eraseStrokeGeometry({
      stroke: base,
      eraserPoints: [{ xPct: 0.5, yPct: 0.5 }],
      pageWidth: 400,
      pageHeight: 100,
      eraserRadiusPx: 20,
      screenToPageScale: 0.5,
    });
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated") return;
    expect(result.geometry.geometry.type).toBe("outline");
  });

  it("keeps centerline width in page px at any zoom", () => {
    const normal = erase();
    const zoomed = eraseStrokeGeometry({
      stroke: base,
      eraserPoints: [{ xPct: 0.5, yPct: 0.5 }],
      pageWidth: 100,
      pageHeight: 100,
      eraserRadiusPx: 10,
      screenToPageScale: 0.5,
    });
    expect(normal.kind).toBe("updated");
    expect(zoomed.kind).toBe("updated");
    if (
      normal.kind !== "updated" ||
      zoomed.kind !== "updated" ||
      normal.geometry.geometry.type !== "outline" ||
      zoomed.geometry.geometry.type !== "outline"
    )
      return;
    const normalY = normal.geometry.geometry.polygons
      .flat(2)
      .map((point) => point.yPct);
    const zoomedY = zoomed.geometry.geometry.polygons
      .flat(2)
      .map((point) => point.yPct);
    expect(Math.max(...normalY) - Math.min(...normalY)).toBeCloseTo(0.02, 4);
    expect(Math.max(...zoomedY) - Math.min(...zoomedY)).toBeCloseTo(0.02, 4);
  });

  it("fails safely for malformed segment metadata and pathological work", () => {
    const malformed: StrokeGeometry = {
      ...base,
      geometry: { type: "centerline", segments: [[]] },
    };
    expect(strokeSegments(malformed)).toEqual([]);
    expect(erase(malformed)).toEqual({
      kind: "rejected",
      reason: "invalid-stroke",
    });

    const tooManySamples = Array.from({ length: 513 }, (_, index) => ({
      xPct: index / 512,
      yPct: 0.5,
    }));
    expect(erase(base, tooManySamples)).toEqual({
      kind: "rejected",
      reason: "budget-exceeded",
    });
  });

  it("does not mutate on non-finite geometry", () => {
    expect(
      erase({ ...base, points: [{ xPct: Number.NaN, yPct: 0.5 }] }),
    ).toEqual({ kind: "rejected", reason: "invalid-stroke" });
  });

  it("preserves a real even-odd hole and can re-erase outline geometry", () => {
    const outline: StrokeGeometry = {
      ...base,
      widthPx: 20,
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.9, yPct: 0.1 },
        { xPct: 0.9, yPct: 0.9 },
        { xPct: 0.1, yPct: 0.9 },
      ],
      geometry: {
        type: "outline",
        polygons: [
          [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.9, yPct: 0.1 },
              { xPct: 0.9, yPct: 0.9 },
              { xPct: 0.1, yPct: 0.9 },
            ],
          ],
        ],
      },
    };
    const first = erase(outline, [{ xPct: 0.5, yPct: 0.5 }]);
    expect(first.kind).toBe("updated");
    if (first.kind !== "updated" || first.geometry.geometry.type !== "outline")
      return;
    expect(first.geometry.geometry.polygons).toHaveLength(1);
    expect(first.geometry.geometry.polygons[0]).toHaveLength(2);
    expect(
      outlineGeometryToSvgPath(first.geometry.geometry.polygons, 100, 100),
    ).toMatch(/^M .* Z M .* Z$/);

    const second = erase(first.geometry, [{ xPct: 0.7, yPct: 0.5 }]);
    expect(second.kind).toBe("updated");
  });

  it("fails closed instead of truncating over-budget canonical output", () => {
    const polygons = Array.from({ length: 129 }, (_, index) => [
      [
        { xPct: index / 1000, yPct: 0.1 },
        { xPct: index / 1000 + 0.0005, yPct: 0.1 },
        { xPct: index / 1000, yPct: 0.2 },
      ],
    ]);
    const oversized: StrokeGeometry = {
      ...base,
      geometry: { type: "outline", polygons },
    };
    expect(erase(oversized)).toEqual({
      kind: "rejected",
      reason: "invalid-stroke",
    });
  });

  it("cuts an ordinary pen loop anywhere along it", () => {
    // Drawn by hand on a phone. The library used before froze the tab on this
    // loop at some sizes and refused it at the rest.
    // prettier-ignore
    const xy = [
    0.0884, 0.6676, 0.0915, 0.6643, 0.0947, 0.661, 0.0979, 0.6578, 0.1007, 0.655, 0.1035, 0.6521,
    0.1049, 0.6508, 0.1063, 0.6493, 0.1077, 0.6477, 0.1091, 0.6461, 0.1119, 0.6428, 0.1147, 0.6395,
    0.1182, 0.6358, 0.1217, 0.632, 0.1226, 0.6311, 0.1234, 0.6301, 0.1243, 0.6291, 0.1252, 0.6283,
    0.1262, 0.6275, 0.1273, 0.6268, 0.1284, 0.6262, 0.1294, 0.6255, 0.1337, 0.6227, 0.1343, 0.6222,
    0.135, 0.6216, 0.1357, 0.6211, 0.1364, 0.6206, 0.1371, 0.6202, 0.1379, 0.6199, 0.1386, 0.6196,
    0.1395, 0.6195, 0.1403, 0.6195, 0.1411, 0.6195, 0.1419, 0.6194, 0.1428, 0.6194, 0.1477, 0.6189,
    0.1484, 0.6188, 0.1491, 0.6187, 0.1498, 0.6186, 0.1505, 0.6184, 0.1512, 0.6184, 0.1519, 0.6184,
    0.1526, 0.6185, 0.1532, 0.6186, 0.1538, 0.6189, 0.1544, 0.6193, 0.155, 0.6196, 0.1556, 0.62, 0.1562,
    0.6204, 0.1568, 0.6208, 0.161, 0.6231, 0.1616, 0.6235, 0.1623, 0.6237, 0.1629, 0.624, 0.1635,
    0.6243, 0.1641, 0.6247, 0.1647, 0.625, 0.1652, 0.6255, 0.1657, 0.626, 0.1661, 0.6265, 0.1665,
    0.6271, 0.1669, 0.6278, 0.1673, 0.6284, 0.1677, 0.6291, 0.168, 0.6297, 0.1708, 0.6339, 0.1712,
    0.6344, 0.1716, 0.6349, 0.172, 0.6354, 0.1724, 0.6359, 0.1728, 0.6364, 0.1731, 0.637, 0.1734,
    0.6375, 0.1737, 0.6381, 0.1738, 0.6387, 0.1739, 0.6393, 0.174, 0.64, 0.174, 0.6406, 0.174, 0.6413,
    0.174, 0.6419, 0.174, 0.6426, 0.174, 0.6433, 0.1744, 0.6484, 0.1744, 0.649, 0.1745, 0.6497, 0.1746,
    0.6504, 0.1747, 0.651, 0.1748, 0.6517, 0.1748, 0.6523, 0.1748, 0.6529, 0.1747, 0.6535,
    ];
    const points = Array.from({ length: xy.length / 2 }, (_, i) => ({ xPct: xy[i * 2]!, yPct: xy[i * 2 + 1]! }));
    for (const widthPx of [1, 2, 6, 12]) {
      for (let i = 0; i < points.length; i += 9) {
        const result = eraseStrokeGeometry({
          stroke: { ...base, points, widthPx },
          eraserPoints: [points[i]!],
          pageWidth: 1728,
          pageHeight: 1296,
          eraserRadiusPx: 12,
          screenToPageScale: 1,
        });
        expect(result.kind).toBe("updated");
      }
    }
  });

  it("leaves the rest of a gentle curve whole, far from the cut", () => {
    const size = 800;
    const curve = Array.from({ length: 82 }, (_, index) => ({
      x: 100 + index * 4,
      y: 300 + Math.sin(index / 6) * 25,
    }));
    const result = eraseStrokeGeometry({
      stroke: { ...base, widthPx: 2.7, points: curve.map(({ x, y }) => ({ xPct: x / size, yPct: y / size })) },
      eraserPoints: [{ xPct: 200 / size, yPct: 260 / size }, { xPct: 200 / size, yPct: 340 / size }],
      pageWidth: size,
      pageHeight: size,
      eraserRadiusPx: 9,
      screenToPageScale: 1,
    });
    if (result.kind !== "updated" || result.geometry.geometry.type !== "outline") throw new Error(result.kind);
    const rings = result.geometry.geometry.polygons.flat();
    const inked = (x: number, y: number) =>
      rings.reduce((inside, ring) => {
        let crossed = inside;
        ring.forEach((one, index) => {
          const two = ring[(index + 1) % ring.length]!;
          const [y1, y2] = [one.yPct * size, two.yPct * size];
          if (y1 > y !== y2 > y && x < ((two.xPct - one.xPct) * size * (y - y1)) / (y2 - y1) + one.xPct * size) {
            crossed = !crossed;
          }
        });
        return crossed;
      }, false);
    const bare = curve.filter(({ x, y }) => Math.abs(x - 200) > 12 && ![-1.2, 0, 1.2].every((off) => inked(x, y + off)));
    expect(bare).toEqual([]);
  });

  it("cuts a long scribble that crosses itself all the way", () => {
    const points = Array.from({ length: 1_000 }, (_, index) => ({
      xPct: 0.1 + (index / 999) * 0.8,
      yPct: index % 2 === 0 ? 0.3 : 0.7,
    }));
    expect(erase({ ...base, points }).kind).toBe("updated");
  });

  it("compacts collinear outline vertices when partially erasing a multi-point highlighter stroke (#423)", () => {
    const denseHighlighter: StrokeGeometry = {
      ...base,
      color: "#fde047",
      opacity: 0.4,
      widthPx: 20,
      points: Array.from({ length: 40 }, (_, index) => ({
        xPct: 0.1 + (index / 39) * 0.8,
        yPct: 0.5,
      })),
      geometry: {
        type: "centerline",
        segments: [
          Array.from({ length: 40 }, (_, index) => ({
            xPct: 0.1 + (index / 39) * 0.8,
            yPct: 0.5,
          })),
        ],
      },
    };
    const result = eraseStrokeGeometry({
      stroke: denseHighlighter,
      eraserPoints: [
        { xPct: 0.5, yPct: 0.4 },
        { xPct: 0.5, yPct: 0.6 },
      ],
      pageWidth: 1_000,
      pageHeight: 800,
      eraserRadiusPx: 14,
      screenToPageScale: 1,
    });
    expect(result.kind).toBe("updated");
    if (result.kind !== "updated" || result.geometry.geometry.type !== "outline") {
      return;
    }
    expect(result.geometry.geometry.polygons).toHaveLength(2);
    const totalVertices = result.geometry.geometry.polygons
      .flat(2)
      .length;
    // Without collinear compaction a 40-point straight highlighter ribbon yields
    // hundreds of redundant edge vertices; compaction keeps the payload small.
    expect(totalVertices).toBeLessThan(80);
    expect(canonicalGeometry(result.geometry)).not.toBeNull();
  });
});
