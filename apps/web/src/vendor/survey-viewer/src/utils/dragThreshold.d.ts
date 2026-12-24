// Walkthru's types for Survey's dragThreshold.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };
export const SHAPE_DRAG_THRESHOLD_PX: Readonly<{ mouse: number; pen: number; touch: number }>;
export function shapeDragThresholdPx(pointerType?: string): number;
export function chebyshevDistance(a: Point | null, b: Point | null): number;
export function hasPassedShapeDragThreshold(start: Point | null, point: Point | null, pointerType?: string): boolean;
