// Walkthru's types for Survey's dimensionLayout.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { DimensionGeometry } from "./dimensionLine";
import type { SurveyMeasureLabel, SurveyMeasureMark } from "./measureScale";

export type DimensionLayout = {
  label: SurveyMeasureLabel | null;
  lines: string[];
  fontPt: number;
  lineHeight: number;
  captionWidth: number;
  captionHeight: number;
  geo: DimensionGeometry | null;
  style: { color: string | null; bg: string | null; bgOpacity: number };
};
export function dimensionMarkLayout(
  mark: SurveyMeasureMark,
  line: { x1: number; y1: number; x2: number; y2: number },
  options?: { measureText?: (text: string, fontPt: number) => number },
): DimensionLayout;
