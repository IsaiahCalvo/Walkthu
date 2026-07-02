export const PDF_DPI_FACTOR = 96 / 72;

// Plan 02-25 — cap react-pdf's `devicePixelRatio` prop. Without a cap,
// react-pdf multiplies the requested `<Page scale>` by the actual
// `window.devicePixelRatio`. On 4K-laptop-at-200%-scale (DPR=3) and
// `baseScale=4`, the bitmap would be `naturalW × 4 × 3 = 12×` natural.
export const MAX_PDF_DEVICE_PIXEL_RATIO = 2;

// Plan 02-28 — Chrome's hard 2D canvas limit is 16384 px per side.
// Use 15000 as a conservative ceiling under Chrome's hard limit to keep
// headroom for edge-case DPR / multiplier interactions.
export const MAX_BITMAP_PX = 15000;

export const MAX_RASTER_SCALE = 14;
export const MAX_FULL_PAGE_SHARP_BITMAP_PIXELS = 24_000_000;
// Detail-tile split: the full-page sharp bitmap stops chasing zoom here and
// stays a cheap backdrop; above it the viewport-sized high-fidelity tile owns
// sharpness. Keeps deep-zoom re-rasters viewport-sized instead of multi-
// megapixel full pages.
export const MAX_FULL_PAGE_SHARP_RASTER_SCALE = 2.5;

// Plan 02-30 — pageBaseScale at/above which we drop DPR to 1.
// This trades DPR multiplier for base-scale multiplier so high zoom levels
// remain under Chrome's canvas dimension limit.
export const ADAPTIVE_DPR_THRESHOLD = 7;

export function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function qualityLabel(
  qualityRatio: number,
): "native-or-better" | "good" | "upscaled" {
  if (qualityRatio >= 1) return "native-or-better";
  if (qualityRatio >= 0.75) return "good";
  return "upscaled";
}

export function isPdfRenderCancellation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    String((err as { name?: unknown }).name) === "RenderingCancelledException"
  );
}

export function pdfDevicePixelRatioForBaseScale(
  baseScale: number,
  devicePixelRatio: number,
): number {
  return baseScale < ADAPTIVE_DPR_THRESHOLD
    ? Math.min(devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)
    : 1;
}

export function maxRasterScaleForPage(
  originalW: number,
  originalH: number,
  dpr: number,
): number {
  const longestEdge = Math.max(originalW, originalH);
  const safeScale = MAX_BITMAP_PX / (longestEdge * PDF_DPI_FACTOR * dpr);
  return Math.min(safeScale, MAX_RASTER_SCALE);
}

export function maxFullPageSharpRasterScale(
  naturalW: number,
  naturalH: number,
  dpr: number,
  fallbackRasterScale: number,
): number {
  const pagePixels = naturalW * naturalH * dpr * dpr;
  if (pagePixels <= 0) return fallbackRasterScale;
  return Math.max(
    fallbackRasterScale,
    Math.min(
      MAX_FULL_PAGE_SHARP_RASTER_SCALE,
      Math.sqrt(MAX_FULL_PAGE_SHARP_BITMAP_PIXELS / pagePixels),
    ),
  );
}
