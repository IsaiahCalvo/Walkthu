/**
 * How wide the Pro and Calligraphy pens are at each point of a stroke. The
 * maths is Survey's own code (vendor/survey-viewer/src/utils/penTypes.js), so
 * both apps draw the same ink: change it in Survey, then sync. This file only
 * turns Walkthru's page-fraction points into page pixels and back.
 */
import {
  penWidthFactors as surveyPenWidthFactors,
  smoothPenInputPoints,
  type PenInputPoint,
} from "@/vendor/survey-viewer/src/utils/penTypes.js";
import type { PenType } from "./pen-types";

export {
  calligraphyFactor,
  proPressureFactor,
  proSpeedFactor,
} from "@/vendor/survey-viewer/src/utils/penTypes.js";

export type PenSamplePoint = PenInputPoint;
/** What the pointer said at one point of a live stroke. */
export type LivePenSample = Omit<PenInputPoint, "x" | "y">;

type PagePoint = { xPct: number; yPct: number };

/**
 * Width factor per point for a stroke drawn with `type` (1 = the picked
 * width), or null for Basic. Points are in page pixels.
 */
export const penWidthFactors: (
  points: ReadonlyArray<PenSamplePoint>,
  type: PenType | undefined,
  width?: number,
) => number[] | null = surveyPenWidthFactors;

export function roundPenFactors(factors: readonly number[]): number[] {
  return factors.map((f) => Math.round(f * 1000) / 1000);
}

/**
 * A Pro or Calligraphy stroke as it is drawn and saved: its points in page
 * pixels with the mouse's pixel steps smoothed out, and the width factor at
 * each. The live stroke and the saved one both come from here, so a stroke
 * does not change when the pen lifts. Null for Basic.
 */
export function variablePenInk(
  stroke: { points: ReadonlyArray<PagePoint>; penSamples?: ReadonlyArray<LivePenSample>; penType?: PenType },
  widthPx: number,
  pageWidth: number,
  pageHeight: number,
): { samples: PenSamplePoint[]; factors: number[] } | null {
  const samples = smoothPenInputPoints(
    stroke.points.map((point, index) => ({
      ...(stroke.penSamples?.[index] ?? {}),
      x: point.xPct * pageWidth,
      y: point.yPct * pageHeight,
    })),
  );
  const factors = penWidthFactors(samples, stroke.penType, widthPx);
  return factors ? { samples, factors } : null;
}
