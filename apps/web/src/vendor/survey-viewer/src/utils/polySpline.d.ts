// Walkthru's types for Survey's polySpline.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type XY = { x: number; y: number };

export const SPLINE_STEP: number;
export function sampleSpline(corners: readonly XY[], step?: number): XY[];
