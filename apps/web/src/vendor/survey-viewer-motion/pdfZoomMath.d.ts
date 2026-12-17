export const WHEEL_NOTCH_STEP_FACTOR: number;
export const WIDTH_FIT_MINIMUM_FRACTION: number;
export const MAX_RENDERED_PAGE_DIMENSION_PX: number;
export function getWidthFitMinimumScale(options: {
  viewportWidth: number;
  pageWidths: number[];
  fraction?: number;
  absoluteMinimumScale?: number;
  maximumScale?: number;
}): number;
export function getDocumentMaximumScale(options: {
  pageWidths?: number[];
  pageHeights?: number[];
  absoluteMaximumScale?: number;
  minimumScale?: number;
  maxRenderedDimensionPx?: number;
}): number;
export function normalizeWheelDelta(deltaY: number, deltaMode?: number, viewportHeight?: number): number;
export function getWheelZoomScale(
  currentScale: number,
  options?: {
    deltaY?: number;
    deltaMode?: number;
    viewportHeight?: number;
    minimumScale?: number;
    maximumScale?: number;
    maximumDelta?: number;
    regime?: "trackpad" | "notch";
  },
): number;
