export const PDF_DPI_FACTOR = 96 / 72;

// Cap react-pdf's `devicePixelRatio` prop. Without a cap,
// react-pdf multiplies the requested `<Page scale>` by the actual
// `window.devicePixelRatio`. On 4K-laptop-at-200%-scale (DPR=3) and
// `baseScale=4`, the bitmap would be `naturalW × 4 × 3 = 12×` natural.
export const MAX_PDF_DEVICE_PIXEL_RATIO = 2;

// Chrome's hard 2D canvas limit is 16384 px per side.
// Use 15000 as a conservative ceiling under Chrome's hard limit to keep
// headroom for edge-case DPR / multiplier interactions.
export const MAX_BITMAP_PX = 15000;

export const MAX_RASTER_SCALE = 14;
export const MAX_FULL_PAGE_SHARP_BITMAP_PIXELS = 24_000_000;
// Above this scale, a viewport-sized detail tile owns sharpness while the
// bounded full-page raster remains a cheap backdrop.
export const MAX_FULL_PAGE_SHARP_RASTER_SCALE = 2.5;

// The retained page canvas used to be a fixed 2x the page's CSS size. For a
// 36 x 24 in drawing sheet that is a 32 MP canvas (127 MP at DPR 2): every
// scroll frame spent seconds handing those textures to the compositor, and
// iOS Safari leaves any canvas over about 16.7 MP blank. Hold it to an area
// budget instead; the sharp bitmap and detail tiles add sharpness when the
// view is zoomed in. Touch devices get a smaller budget (Survey uses 3 MP).
export const MAX_BASE_PAGE_BITMAP_PIXELS = 8_000_000;
export const MAX_BASE_PAGE_BITMAP_PIXELS_TOUCH = 4_000_000;
export const MAX_FULL_PAGE_SHARP_BITMAP_PIXELS_TOUCH = 8_000_000;
// Desktop sharp-bitmap budget for the page canvas budget above (the 24 MP
// ceiling stays the hard limit for any one full-page render).
export const MAX_FULL_PAGE_SHARP_BITMAP_PIXELS_DESKTOP = 16_000_000;
export const MIN_BASE_PAGE_RASTER_SCALE = 0.25;

export type PdfRasterPixelBudget = {
  basePixels: number;
  sharpPixels: number;
};

export function isTouchPrimaryDevice(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(pointer: coarse), (hover: none)").matches;
}

export function pdfRasterPixelBudget(
  touch: boolean = isTouchPrimaryDevice(),
): PdfRasterPixelBudget {
  return touch
    ? {
        basePixels: MAX_BASE_PAGE_BITMAP_PIXELS_TOUCH,
        sharpPixels: MAX_FULL_PAGE_SHARP_BITMAP_PIXELS_TOUCH,
      }
    : {
        basePixels: MAX_BASE_PAGE_BITMAP_PIXELS,
        sharpPixels: MAX_FULL_PAGE_SHARP_BITMAP_PIXELS_DESKTOP,
      };
}

/** Raster scale for the retained page canvas: the preferred scale, unless
 * that would put the canvas over `maxPixels`. */
export function basePageRasterScale(
  naturalW: number,
  naturalH: number,
  dpr: number,
  preferredScale: number,
  maxPixels: number,
): number {
  const pagePixels = naturalW * naturalH * dpr * dpr;
  if (!(pagePixels > 0)) return preferredScale;
  return Math.min(
    preferredScale,
    Math.max(MIN_BASE_PAGE_RASTER_SCALE, Math.sqrt(maxPixels / pagePixels)),
  );
}

// Drop DPR to 1 at high page scales.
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
  maxPixels: number = MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
): number {
  const pagePixels = naturalW * naturalH * dpr * dpr;
  if (pagePixels <= 0) return fallbackRasterScale;
  return Math.max(
    fallbackRasterScale,
    Math.min(
      MAX_FULL_PAGE_SHARP_RASTER_SCALE,
      Math.sqrt(maxPixels / pagePixels),
    ),
  );
}
