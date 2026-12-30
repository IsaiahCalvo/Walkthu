// Walkthru's types for Survey's holdToShape.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };

/** `angle`: a rect or ellipse turned about its centre (shapeReader.js, heldShapeAdjust.js). */
export type StrokeFit =
  | { kind: "line" | "rect" | "ellipse"; start: Point; end: Point; angle?: number }
  | { kind: "arrow"; start: Point; end: Point; wings: [Point, Point]; angle?: undefined }
  | { kind: "triangle" | "polygon"; vertices: Point[]; angle?: undefined };

/** `scale`: screen px per unit of the points. */
type FitOptions = { lineOnly?: boolean; scale?: number };

export const SMART_INK_HOLD_MS: number;
export const SMART_INK_STILL_PX: number;
/** Calls `onRest` once the pen rests; it returns whether the stroke read as a shape. */
export function createHoldWatch(onRest: () => boolean): { move(x: number, y: number): void; stop(): void };
export function fitStroke(points: ReadonlyArray<Point> | null | undefined, options?: FitOptions): StrokeFit | null;
export function keepFitOnPage(fit: StrokeFit | null, width: number, height: number): StrokeFit | null;
export function fittedPreviewPoints(fit: StrokeFit | null | undefined): Point[] | null;
