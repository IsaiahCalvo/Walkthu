import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { MAX_ERASER_SAMPLES } from "./geometry-eraser";
import {
  advancePartialEraserDrag,
  appendPartialEraserSample,
  beginPartialEraserDrag,
  strokeIntersectsEraserBounds,
  strokePointBounds,
} from "./use-eraser-drag";

describe("partial erase broad phase", () => {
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
