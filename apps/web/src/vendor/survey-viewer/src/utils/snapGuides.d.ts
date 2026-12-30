// Walkthru's types for Survey's snapGuides.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SnapBox = { left: number; top: number; width: number; height: number };
export type SnapEdges = { left: number; top: number; right: number; bottom: number; cx: number; cy: number };
export type SnapFeature = { name?: string; kind: "edge" | "center"; value: number };
export type SnapFeatures = { x: SnapFeature[]; y: SnapFeature[] };
export type SnapGuideLine = { axis: "x" | "y"; value: number; min: number; max: number };
/** `square`: squareSnap.js's corner-to-corner line, for a shape held at a square or circle. */
export type SnapGuides = {
  lines: SnapGuideLine[];
  points: Array<{ x: number; y: number }>;
  square?: { x1: number; y1: number; x2: number; y2: number };
};
export const SNAP_DISTANCE_PX: number;
export const SNAP_GUIDE_OVERHANG_PX: number;
export const SNAP_GUIDE_STROKE_PX: number;
export const SNAP_GUIDE_DASH_PX: number;
export const SNAP_MARK_HALF_PX: number;
export const SNAP_CONTENT_COLOR: string;
export function isSnapFreeModifier(event: { altKey?: boolean } | null): boolean;
export function boxEdges(box: SnapBox | null | undefined): SnapEdges | null;
export function shiftBox(box: SnapBox, dx: number, dy: number): SnapBox;
export function unionBox(boxes: ReadonlyArray<SnapBox | null>): SnapBox | null;
export function snapFeatures(box: SnapBox, which?: readonly string[] | null): SnapFeatures;
export function findSnapOffset(
  features: SnapFeatures,
  targets: readonly SnapBox[],
  threshold: number,
): { dx: number; dy: number; snappedX: boolean; snappedY: boolean };
export function buildSnapGuides(
  box: SnapBox,
  features: SnapFeatures,
  targets: readonly SnapBox[],
  eps?: number,
): SnapGuides | null;
export function withSquareGuide(guides: SnapGuides | null, square: SnapGuides["square"] | null): SnapGuides | null;
export function snapMoveFrame(
  box: SnapBox,
  dx: number,
  dy: number,
  targets: readonly SnapBox[],
  threshold: number,
): { dx: number; dy: number; guides: SnapGuides | null };
export function snapRotationDegrees(
  angle: number,
  options?: { shift?: boolean; free?: boolean; magnet?: boolean; step?: number },
): number;
export function lockAspectToBiggerMove(scaleX: number, scaleY: number, startX?: number, startY?: number): { scaleX: number; scaleY: number };
