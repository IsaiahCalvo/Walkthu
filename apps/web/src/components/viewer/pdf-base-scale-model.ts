import {
  PDF_DPI_FACTOR,
  maxFullPageSharpRasterScale,
  maxRasterScaleForPage,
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
  initialBaseScale,
}: {
  baseScale: number;
  devicePixelRatio: number;
  originalSize: PdfPageSize | null;
  naturalSize: PdfPageSize | null;
  initialBaseScale: number;
}): PdfBaseScaleMetrics {
  const dpr = devicePixelRatio;
  const safeRasterScale = originalSize
    ? Math.min(
        baseScale,
        maxRasterScaleForPage(originalSize.width, originalSize.height, dpr),
      )
    : baseScale;
  const cheapPageRasterScale = initialBaseScale;
  const effectiveVisibleDpr = dpr;
  const fullPageSharpRasterScale =
    naturalSize && originalSize
      ? Math.min(
          safeRasterScale,
          maxFullPageSharpRasterScale(
            naturalSize.width,
            naturalSize.height,
            dpr,
            initialBaseScale,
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
