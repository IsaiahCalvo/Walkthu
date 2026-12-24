// Walkthru's types for Survey's resizeMinimum.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const MIN_RESIZE_PAGE_UNITS: number;
export function minResizeScale(rawSize: number, startScale?: number, minSize?: number): number;
export function clampResizeScale(
  scale: number,
  options?: { rawSize?: number; startScale?: number; allowFlip?: boolean; minSize?: number },
): number;
