// Walkthru's types for Survey's measureScale.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { AnnotationMeasure, MeasureKind, MeasureScale } from "@/lib/measure/measure-scale";

type Point = { x: number; y: number };
/** A measured mark in Survey's own form (lib/measure/survey-measure.ts builds one). */
export type SurveyMeasureMark = {
  type: string;
  stroke?: string;
  strokeWidth?: number;
  left: number;
  top: number;
  width?: number;
  height?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: Point[];
  pathOffset?: Point;
  data: { measure: AnnotationMeasure; spline?: { step: number } };
};
export type SurveyMeasureLabel = {
  kind: MeasureKind;
  /** The caption: `lines` joined by newlines when it has settings of its own. */
  text: string;
  lines?: string[];
  value: number;
  /** The plain reading, whatever the caption shows. */
  reading?: string;
  x: number;
  y: number;
  angle: number;
  fontPx?: number;
  above?: { angle: number; extra: number };
};
export type SurveyMeasurePill = {
  cx: number;
  cy: number;
  fontSize: number;
  width: number;
  height: number;
  radius: number;
  angle: number;
  lines: string[];
  lineHeight: number;
};
export const MEASURE_LABEL_MAX_CHARS: number;
export function formatMeasureLength(lengthPt: number, scale: MeasureScale | null | undefined): string;
export function formatMeasureArea(areaPt2: number, scale: MeasureScale | null | undefined): string;
export function polygonAreaPt(points: ReadonlyArray<Point>): number;
export function buildMeasureLabel(mark: SurveyMeasureMark, pageScale: MeasureScale | null | undefined): SurveyMeasureLabel | null;
export function layoutMeasureLabel(
  label: Pick<SurveyMeasureLabel, "kind" | "text" | "x" | "y" | "angle"> & Partial<SurveyMeasureLabel>,
  unitsPerPx?: number,
  page?: { width: number; height: number } | null,
): SurveyMeasurePill | null;
export function applyMeasureEdit<T extends SurveyMeasureMark>(mark: T, changes: Record<string, unknown>): T;
export function convertMeasureDepth(
  depth: number,
  fromScale: MeasureScale | null | undefined,
  toScale: MeasureScale | null | undefined,
): number;
export function carryMeasureDepth(
  depth: number,
  fromScale: MeasureScale | null | undefined,
  toScale: MeasureScale | null | undefined,
  storage?: Storage,
): number;
export function measureDepthText(depth: number): string;
export function normalizeMeasureDepth(value: unknown): number | null;
export function parseMeasureDepth(text: string, scale: MeasureScale | null | undefined): number | null;
/** What a depth box says. Left as it was shown, it is still the exact depth. */
export function readMeasureDepthText(text: string, scale: MeasureScale | null | undefined, shownDepth: unknown): number | null;
export function loadMeasureDepth(storage?: Storage): number;
export function rememberMeasureDepth(depth: number, storage?: Storage): void;
export function loadRecentMeasureScales(storage?: Storage): MeasureScale[];
export function rememberRecentMeasureScale(scale: MeasureScale, storage?: Storage): MeasureScale[];
export function loadCustomMeasureScales(storage?: Storage): MeasureScale[];
export function rememberCustomMeasureScale(scale: MeasureScale, storage?: Storage): MeasureScale[];
export function forgetCustomMeasureScale(index: number, storage?: Storage): MeasureScale[];
export function customMeasureScaleIndex(list: MeasureScale[], scale: MeasureScale | null): number;
