import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  selectionBBox,
  transformStroke,
  type StrokeTransform,
} from "./stroke-selection-model";
import { shapeDraftStroke } from "../stroke-layer/shape-geometry";

const stroke: AnnotationStroke = {
  points: [
    { xPct: 0.2, yPct: 0.3 },
    { xPct: 0.4, yPct: 0.5 },
  ],
  color: "#000000",
  opacity: 1,
  widthPx: 4,
};

describe("saved stroke selection geometry", () => {
  it("computes a proportional bbox in non-square page space", () => {
    expect(selectionBBox(stroke, 400, 200)).toEqual({
      left: 78,
      top: 58,
      width: 84,
      height: 44,
    });
  });

  it("pads by half the ink width in page px, at any zoom", () => {
    const atHalf = selectionBBox(stroke, 400, 200, 0.5);
    expect(atHalf).toEqual(selectionBBox(stroke, 400, 200, 2));
    expect(atHalf).toEqual({
      left: 78,
      top: 58,
      width: 84,
      height: 44,
    });
  });

  it("moves, rotates, and resizes in page pixels without percent warping", () => {
    const transforms: StrokeTransform[] = [
      { kind: "move", dx: 40, dy: 20 },
      { kind: "rotate", angleDeg: 90, cx: 120, cy: 80 },
      { kind: "resize", anchorX: 80, anchorY: 60, scaleX: 1.5, scaleY: 0.5 },
    ];
    for (const transform of transforms) {
      const result = transformStroke(stroke, transform, 400, 200);
      expect(result).not.toBeNull();
      expect(result?.points.every((point) => Number.isFinite(point.xPct))).toBe(
        true,
      );
      expect(result?.color).toBe(stroke.color);
    }
    expect(transformStroke(stroke, transforms[0]!, 400, 200)?.points).toEqual([
      { xPct: 0.3, yPct: 0.4 },
      { xPct: 0.5, yPct: 0.6 },
    ]);
  });

  it("rejects the whole transform at page bounds instead of clamping points", () => {
    expect(
      transformStroke(stroke, { kind: "move", dx: 1000, dy: 0 }, 400, 200),
    ).toBeNull();
  });

  it.each(["line", "arrow", "rect", "ellipse"] as const)(
    "preserves the %s marker across transforms",
    (kind) => {
      const shaped = shapeDraftStroke({
        tool: `shape-${kind}`,
        start: { xPct: 0.2, yPct: 0.2 },
        end: { xPct: 0.6, yPct: 0.6 },
        constrain: false,
        pageWidth: 400,
        pageHeight: 200,
        color: "#000000",
        widthPx: 2,
      });
      expect(
        transformStroke(
          shaped!,
          { kind: "move", dx: 10, dy: 10 },
          400,
          200,
        )?.shape,
      ).toEqual({ kind });
    },
  );

  it("rejects non-finite and over-budget input", () => {
    expect(
      selectionBBox({ ...stroke, points: [{ xPct: NaN, yPct: 0 }] }, 100, 100),
    ).toBeNull();
    expect(
      transformStroke(
        stroke,
        { kind: "move", dx: Number.POSITIVE_INFINITY, dy: 0 },
        100,
        100,
      ),
    ).toBeNull();
  });

  it("bounds and transforms every outline polygon and hole vertex", () => {
    const outlined = {
      ...stroke,
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.9, yPct: 0.1 },
        { xPct: 0.9, yPct: 0.9 },
        { xPct: 0.1, yPct: 0.9 },
      ],
      geometry: {
        type: "outline" as const,
        polygons: [
          [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.9, yPct: 0.1 },
              { xPct: 0.9, yPct: 0.9 },
              { xPct: 0.1, yPct: 0.9 },
            ],
            [
              { xPct: 0.4, yPct: 0.4 },
              { xPct: 0.6, yPct: 0.4 },
              { xPct: 0.6, yPct: 0.6 },
              { xPct: 0.4, yPct: 0.6 },
            ],
          ],
        ],
      },
    };
    expect(selectionBBox(outlined, 100, 100)).toEqual({
      left: 10,
      top: 10,
      width: 80,
      height: 80,
    });
    const moved = transformStroke(
      outlined,
      { kind: "move", dx: 5, dy: 5 },
      100,
      100,
    ) as typeof outlined | null;
    expect(moved?.geometry.polygons[0]?.[1]?.[0]).toEqual({
      xPct: 0.45,
      yPct: 0.45,
    });
    expect(moved?.points).toEqual(moved?.geometry.polygons[0]?.[0]);
  });
});
