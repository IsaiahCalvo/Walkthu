// Walkthru's types for Survey's lineRenderHelpers.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const LINE_ENDING_SET_DRAWBOARD: "drawboard";
export type ArrowheadShape =
  | { type: "circle"; cx: number; cy: number; r: number; fill: string; stroke: string; strokeWidth: number }
  | { type: "path"; points: { x: number; y: number }[]; closed: boolean; fill: string; stroke: string; strokeWidth: number };
export type ArrowheadRenderSpec = { kind: string; shapes?: ArrowheadShape[] };
export function buildArrowheadRenderSpec(
  style: string,
  tipX: number,
  tipY: number,
  angleDeg: number,
  color: string,
  strokeWidth: number,
  options?: { geometry?: string | null; fill?: string | null; length?: number | null },
): ArrowheadRenderSpec;
export function lineEndingBodyInset(style: string, strokeWidth: number, geometry?: string | null, length?: number | null): number;
export const HEAD_LENGTH_SHARE: number;
export function pathLength(points: readonly { x: number; y: number }[]): number;
