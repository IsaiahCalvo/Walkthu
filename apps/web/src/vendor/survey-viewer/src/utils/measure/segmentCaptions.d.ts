// Walkthru's types for Survey's segmentCaptions.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { MeasureScale, MeasureSegmentPlace } from "@/lib/measure/measure-scale";
import type { SurveyMeasureMark } from "./measureScale";

export type SegmentCaption = {
  index: number;
  x: number;
  y: number;
  angle: number;
  along: number;
  place: MeasureSegmentPlace;
  text: string;
  fontPt: number;
};
export function measureSegmentCaptions(mark: SurveyMeasureMark, scale: MeasureScale | null | undefined): SegmentCaption[];
export function polylengthTotalPlace(
  mark: SurveyMeasureMark,
  scale: MeasureScale | null | undefined,
): { x: number; y: number; above: { angle: number; extra: number } } | null;
