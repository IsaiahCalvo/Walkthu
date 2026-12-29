// Walkthru's types for Survey's measureFormat.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { MeasureDisplay, MeasureScale, PaperUnit } from "@/lib/measure/measure-scale";

export const MEASURE_DISPLAYS: ReadonlyArray<{ id: MeasureDisplay; label: string; fractional?: boolean }>;
export const FRACTION_PRECISIONS: ReadonlyArray<{ value: number; label: string }>;
export const DECIMAL_PRECISIONS: ReadonlyArray<{ value: number; label: string }>;
export const PAPER_UNITS: ReadonlyArray<PaperUnit>;
export const CUSTOM_SCALE_TITLE_MAX: number;
export function isMeasureDisplay(id: unknown): id is MeasureDisplay;
export function isFractionalDisplay(id: unknown): boolean;
export function normalizeMeasurePrecision(display: MeasureDisplay, precision: number | null | undefined): number;
export function typedUnitForDisplay(display: MeasureDisplay): string;
export function displayForScaleUnit(unit: string): MeasureDisplay;
export function displayFollowingUnit(display: MeasureDisplay, fromUnit: string, toUnit: string | undefined): MeasureDisplay | null;
export function customMeasureScale(options: {
  paper: string;
  paperUnit?: PaperUnit;
  realText: string;
  display: MeasureDisplay;
  precision: number;
  title?: string;
}): MeasureScale | null;
export function customScaleInputs(
  scale: MeasureScale | null,
): { paper: string; paperUnit: PaperUnit; real: string; title: string } | null;
export function readDefaultMeasureScale(storage?: Storage): MeasureScale | null;
export function saveDefaultMeasureScale(scale: MeasureScale | null, storage?: Storage): void;
