// Walkthru's types for Survey's dimensionLine.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type DimensionPoint = { x: number; y: number };
export type DimensionGeometry = {
  a: DimensionPoint;
  b: DimensionPoint;
  segments: Array<[DimensionPoint, DimensionPoint]>;
  extensions: Array<[DimensionPoint, DimensionPoint]>;
  chevrons: Array<[DimensionPoint, DimensionPoint, DimensionPoint]>;
  caption: { x: number; y: number; angle: number };
  elbow: DimensionPoint[] | null;
};
export const DIMENSION_LEADER_PT: number;
export const DIMENSION_CAPTION_PT: number;
export const DIMENSION_EXTENSION_PT: number;
export function dimensionCaptionPt(obj: { strokeWidth?: number }): number;
export function dimensionCaptionWidth(text: string, fontPt?: number): number;
export function dimensionLineGeometry(
  line: { x1: number; y1: number; x2: number; y2: number },
  options?: { leader?: number; captionWidth?: number; captionHeight?: number; place?: "inline" | "above" },
): DimensionGeometry | null;
