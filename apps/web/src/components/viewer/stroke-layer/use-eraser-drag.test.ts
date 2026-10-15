import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { MAX_ERASER_SAMPLES } from "./geometry-eraser";
import {
  advancePartialEraserDrag,
  appendPartialEraserSample,
  beginPartialEraserDrag,
  strokeIntersectsEraserBounds,
  strokePointBounds,
  strokeTouchesEraser,
} from "./use-eraser-drag";

describe("partial erase broad phase", () => {
  const ink: AnnotationStroke = { points: [{ xPct: .1, yPct: .5 }, { xPct: .9, yPct: .5 }], color: "#000000", opacity: 1, widthPx: 2 };
  const touches = (stroke: AnnotationStroke, from = { xPct: .5, yPct: 0 }, to = { xPct: .5, yPct: 1 }) => strokeTouchesEraser({ stroke, from, to, pageWidth: 100, pageHeight: 100, eraserRadiusPx: 1, screenToPageScale: 1 });

  it("finds whole-mark ink between sparse samples and keeps hollow interiors empty", () => {
    expect(touches(ink)).toBe(true);
    const ring = [{ xPct: .1, yPct: .1 }, { xPct: .9, yPct: .1 }, { xPct: .9, yPct: .9 }, { xPct: .1, yPct: .9 }, { xPct: .1, yPct: .1 }];
    const shape = { ...ink, points: ring, geometry: { type: "centerline" as const, segments: [ring] }, shape: { kind: "rect" as const } };
    expect(touches(shape, { xPct: .3, yPct: .5 }, { xPct: .7, yPct: .5 })).toBe(false);
    expect(touches(shape)).toBe(true);
  });

  it("hits surviving outline islands while preserving erased holes", () => {
    const ring = [{ xPct: .1, yPct: .1 }, { xPct: .9, yPct: .1 }, { xPct: .9, yPct: .9 }, { xPct: .1, yPct: .9 }];
    const hole = [{ xPct: .3, yPct: .3 }, { xPct: .7, yPct: .3 }, { xPct: .7, yPct: .7 }, { xPct: .3, yPct: .7 }];
    const stroke = { ...ink, points: ring, geometry: { type: "outline" as const, polygons: [[ring, hole]] } };
    expect(touches(stroke, { xPct: .4, yPct: .5 }, { xPct: .6, yPct: .5 })).toBe(false);
    expect(touches(stroke, { xPct: .2, yPct: .5 }, { xPct: .2, yPct: .5 })).toBe(true);
  });

  it("plain text uses measured lines while the painted callout box counts as ink", () => {
    const points = [{ xPct: .1, yPct: .1 }, { xPct: .9, yPct: .1 }, { xPct: .9, yPct: .9 }, { xPct: .1, yPct: .9 }, { xPct: .1, yPct: .1 }];
    const text = { ...ink, points, text: { kind: "text" as const, value: "Room", fontSizePx: 16 } };
    expect(touches(text, { xPct: .5, yPct: .5 }, { xPct: .5, yPct: .5 })).toBe(false);
    expect(strokeTouchesEraser({ stroke: text, from: { xPct: .5, yPct: .5 }, to: { xPct: .5, yPct: .5 }, pageWidth: 100, pageHeight: 100, eraserRadiusPx: 1, screenToPageScale: 1, textBounds: [{ left: .4, right: .6, top: .4, bottom: .6 }] })).toBe(true);
    expect(touches({ ...text, text: { ...text.text, kind: "callout" } }, { xPct: .5, yPct: .5 }, { xPct: .5, yPct: .5 })).toBe(true);
  });
  it("rejects the whole drag instead of truncating excess samples", () => {
    const samples = Array.from({ length: MAX_ERASER_SAMPLES }, (_, index) => ({
      xPct: index / MAX_ERASER_SAMPLES,
      yPct: 0.5,
    }));

    expect(
      appendPartialEraserSample(samples, { xPct: 1, yPct: 0.5 }),
    ).toEqual({ kind: "rejected", reason: "budget-exceeded" });
  });

  it("preserves rapid samples without waiting for a render", () => {
    let drag = beginPartialEraserDrag({ xPct: 0.1, yPct: 0.1 });
    drag = advancePartialEraserDrag(drag, { xPct: 0.2, yPct: 0.2 });
    drag = advancePartialEraserDrag(drag, { xPct: 0.3, yPct: 0.3 });

    expect(drag).toEqual({
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.3, yPct: 0.3 },
      ],
      rejected: false,
    });
  });

  it("keeps a budget rejection sticky for later rapid samples", () => {
    let drag = {
      points: Array.from({ length: MAX_ERASER_SAMPLES }, (_, index) => ({
        xPct: index / MAX_ERASER_SAMPLES,
        yPct: 0.5,
      })),
      rejected: false,
    };
    drag = advancePartialEraserDrag(drag, { xPct: 1, yPct: 0.5 });
    drag = advancePartialEraserDrag(drag, { xPct: 0.5, yPct: 1 });

    expect(drag.rejected).toBe(true);
    expect(drag.points).toHaveLength(MAX_ERASER_SAMPLES);
  });

  it("includes thick visible ink when centerlines do not overlap", () => {
    const thickStroke: AnnotationStroke = {
      points: [
        { xPct: 0.1, yPct: 0.6 },
        { xPct: 0.9, yPct: 0.6 },
      ],
      color: "#fde047",
      opacity: 0.4,
      widthPx: 40,
    };
    const eraser = strokePointBounds([{ xPct: 0.5, yPct: 0.5 }]);
    expect(eraser).not.toBeNull();
    expect(
      strokeIntersectsEraserBounds(
        thickStroke,
        eraser!,
        (8 + thickStroke.widthPx / 2) / 100,
        (8 + thickStroke.widthPx / 2) / 100,
      ),
    ).toBe(true);
  });

  it("bounds all outline polygons instead of only the legacy mirror", () => {
    const stroke = {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.2, yPct: 0.1 },
        { xPct: 0.1, yPct: 0.2 },
      ],
      geometry: {
        type: "outline" as const,
        polygons: [
          [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.2, yPct: 0.1 },
              { xPct: 0.1, yPct: 0.2 },
            ],
          ],
          [
            [
              { xPct: 0.8, yPct: 0.8 },
              { xPct: 0.9, yPct: 0.8 },
              { xPct: 0.8, yPct: 0.9 },
            ],
          ],
        ],
      },
      color: "#000",
      opacity: 1,
      widthPx: 2,
    };
    expect(
      strokeIntersectsEraserBounds(
        stroke,
        { left: 0.85, right: 0.85, top: 0.85, bottom: 0.85 },
        0.01,
        0.01,
      ),
    ).toBe(true);
  });
});
