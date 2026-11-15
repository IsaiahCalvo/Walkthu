import {
  PDF_DPI_FACTOR,
  basePageRasterScale,
  maxFullPageSharpRasterScale,
  maxRasterScaleForPage,
  pdfRasterPixelBudget,
  type PdfRasterPixelBudget,
} from "./pdf-render-math";

export type PdfPageSize = {
  width: number;
  height: number;
};

export type PdfBaseScaleMetrics = {
  dpr: number;
  safeRasterScale: number;
  cheapPageRasterScale: number;
  effectiveVisibleDpr: number;
  fullPageSharpRasterScale: number;
};

export type PdfBaseScaleLayout = {
  outerWidth: number;
  outerHeight: number;
  innerNaturalW: number;
  innerNaturalH: number;
  renderWidth: number;
  renderHeight: number;
  ratio: number;
};

export type PdfPageColumnAlignment = {
  inlineOffset: number;
  transform: string;
};

export function getPdfPageColumnAlignment({
  columnWidth,
  pageWidth,
}: {
  columnWidth: number;
  pageWidth: number;
}): PdfPageColumnAlignment {
  const rawOffset = (columnWidth - pageWidth) / 2;
  const inlineOffset = Object.is(rawOffset, -0) ? 0 : rawOffset;
  return {
    inlineOffset,
    transform: `translateX(${inlineOffset}px)`,
  };
}

export function getPdfBaseScaleMetrics({
  baseScale,
  devicePixelRatio,
  originalSize,
  naturalSize,
  layoutSize = null,
  initialBaseScale,
  budgetDevicePixelRatio = devicePixelRatio,
  pixelBudget = pdfRasterPixelBudget(),
  screenSize = currentScreenSize(),
}: {
  baseScale: number;
  devicePixelRatio: number;
  originalSize: PdfPageSize | null;
  naturalSize: PdfPageSize | null;
  /** Page size known before the page loads; sizes the canvas budget early. */
  layoutSize?: PdfPageSize | null;
  initialBaseScale: number;
  /** DPR the budget is figured with. Kept steady across zoom so the retained
   * canvas is not redrawn when the render DPR drops at deep zoom. */
  budgetDevicePixelRatio?: number;
  pixelBudget?: PdfRasterPixelBudget;
  /** The device screen; the retained canvas need not be sharper than a page
   * fitted to it. Sharp bitmaps and tiles cover zooming in. */
  screenSize?: PdfPageSize | null;
}): PdfBaseScaleMetrics {
  const dpr = devicePixelRatio;
  const safeRasterScale = originalSize
    ? Math.min(
        baseScale,
        maxRasterScaleForPage(originalSize.width, originalSize.height, dpr),
      )
    : baseScale;
  const sizeForBudget = naturalSize ?? layoutSize;
  const cheapPageRasterScale = sizeForBudget
    ? basePageRasterScale(
        sizeForBudget.width,
        sizeForBudget.height,
        budgetDevicePixelRatio,
        Math.min(
          initialBaseScale,
          screenFitRasterScale(sizeForBudget, screenSize),
        ),
        pixelBudget.basePixels,
      )
    : initialBaseScale;
  const effectiveVisibleDpr = dpr;
  const fullPageSharpRasterScale =
    naturalSize && originalSize
      ? Math.min(
          safeRasterScale,
          maxFullPageSharpRasterScale(
            naturalSize.width,
            naturalSize.height,
            dpr,
            cheapPageRasterScale,
            pixelBudget.sharpPixels,
          ),
        )
      : safeRasterScale;

  return {
    dpr,
    safeRasterScale,
    cheapPageRasterScale,
    effectiveVisibleDpr,
    fullPageSharpRasterScale,
  };
}

export function getPdfBaseScaleLayout({
  naturalSize,
  userScale,
  cheapPageRasterScale,
  shimmerWidth,
  shimmerHeight,
}: {
  naturalSize: PdfPageSize | null;
  userScale: number;
  cheapPageRasterScale: number;
  shimmerWidth: number;
  shimmerHeight: number;
}): PdfBaseScaleLayout {
  const outerWidth = (naturalSize?.width ?? shimmerWidth) * userScale;
  const outerHeight = (naturalSize?.height ?? shimmerHeight) * userScale;
  const innerNaturalW = naturalSize?.width ?? shimmerWidth;
  const innerNaturalH = naturalSize?.height ?? shimmerHeight;
  const renderWidth = innerNaturalW * cheapPageRasterScale;
  const renderHeight = innerNaturalH * cheapPageRasterScale;
  const ratio = userScale / cheapPageRasterScale;

  return {
    outerWidth,
    outerHeight,
    innerNaturalW,
    innerNaturalH,
    renderWidth,
    renderHeight,
    ratio,
  };
}

export function getPdfCssSizeFromOriginalSize({
  originalWidth,
  originalHeight,
}: {
  originalWidth: number;
  originalHeight: number;
}): PdfPageSize {
  return {
    width: originalWidth * PDF_DPI_FACTOR,
    height: originalHeight * PDF_DPI_FACTOR,
  };
}

function currentScreenSize(): PdfPageSize | null {
  if (typeof window === "undefined" || !window.screen) return null;
  const { width, height } = window.screen;
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Raster scale at which a page fits inside a square as wide as the screen's
 * long side (so turning a phone or tablet does not redraw it). A fitted
 * 36 x 24 in sheet on a 1440 px screen needs about 0.42, not 2.
 */
export function screenFitRasterScale(
  page: PdfPageSize,
  screen: PdfPageSize | null,
): number {
  const pageLong = Math.max(page.width, page.height);
  if (!screen || !(pageLong > 0)) return Number.POSITIVE_INFINITY;
  return Math.max(screen.width, screen.height) / pageLong;
}
