// Walkthru's types for Survey's drawReadout.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { MeasureScale } from "@/lib/measure/measure-scale";

type Point = { x: number; y: number };
export function drawReadout(
  start: Point,
  end: Point,
  scale: MeasureScale | null | undefined,
  unitsPerPx?: number,
  page?: { width: number; height: number } | null,
): { text: string; x: number; y: number } | null;
