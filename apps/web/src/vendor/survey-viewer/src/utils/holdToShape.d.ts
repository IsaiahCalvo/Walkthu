// Walkthru's types for Survey's holdToShape.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };

/** `angle`: a held rect or ellipse turned about its centre (heldShapeAdjust.js). */
export type StrokeFit =
  | { kind: "line" | "rect" | "ellipse"; start: Point; end: Point; angle?: number }
  | { kind: "arrow"; start: Point; end: Point; wings: [Point, Point]; angle?: undefined }
  | { kind: "triangle"; vertices: [Point, Point, Point]; angle?: undefined };

export const SMART_INK_HOLD_MS: number;
export const SMART_INK_STILL_PX: number;
export function fitStroke(points: ReadonlyArray<Point> | null | undefined, options?: { lineOnly?: boolean }): StrokeFit | null;
export function fittedPreviewPoints(fit: StrokeFit | null | undefined): Point[] | null;
