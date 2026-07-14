import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  strokeIntersectsEraserBounds,
  strokePointBounds,
} from "./use-eraser-drag";

describe("partial erase broad phase", () => {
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
