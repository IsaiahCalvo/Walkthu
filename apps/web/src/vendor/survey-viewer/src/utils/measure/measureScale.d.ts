// Walkthru's types for Survey's measureScale.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { MeasureScale } from "@/lib/measure/measure-scale";

type Point = { x: number; y: number };
export function formatMeasureLength(lengthPt: number, scale: MeasureScale | null | undefined): string;
export function formatMeasureArea(areaPt2: number, scale: MeasureScale | null | undefined): string;
export function polygonAreaPt(points: ReadonlyArray<Point>): number;
export function loadRecentMeasureScales(storage?: Storage): MeasureScale[];
export function rememberRecentMeasureScale(scale: MeasureScale, storage?: Storage): MeasureScale[];
export function loadCustomMeasureScales(storage?: Storage): MeasureScale[];
export function rememberCustomMeasureScale(scale: MeasureScale, storage?: Storage): MeasureScale[];
export function forgetCustomMeasureScale(index: number, storage?: Storage): MeasureScale[];
export function customMeasureScaleIndex(list: MeasureScale[], scale: MeasureScale | null): number;
