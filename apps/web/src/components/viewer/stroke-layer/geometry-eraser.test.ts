import { diff, union } from "martinez-polygon-clipping";
import { describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  canonicalGeometry,
  eraseStrokeGeometry,
  outlineGeometryToSvgPath,
  strokeSegments,
  type StrokeGeometry,
} from "./geometry-eraser";

vi.mock("martinez-polygon-clipping", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("martinez-polygon-clipping")>();
  return {
    ...actual,
    diff: vi.fn(actual.diff),
    union: vi.fn(actual.union),
  };
});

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

  it("rejects adversarial work before invoking polygon clipping", () => {
    vi.mocked(union).mockClear();
    vi.mocked(diff).mockClear();
    const points = Array.from({ length: 1_000 }, (_, index) => ({
      xPct: 0.1 + (index / 999) * 0.8,
      yPct: index % 2 === 0 ? 0.49 : 0.51,
    }));
    expect(erase({ ...base, points })).toEqual({
      kind: "rejected",
      reason: "budget-exceeded",
    });
    expect(union).not.toHaveBeenCalled();
    expect(diff).not.toHaveBeenCalled();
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
