import { describe, expect, it } from "vitest";
import {
  ADAPTIVE_DPR_THRESHOLD,
  MAX_BITMAP_PX,
  MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
  MAX_FULL_PAGE_SHARP_RASTER_SCALE,
  MAX_PDF_DEVICE_PIXEL_RATIO,
  MAX_RASTER_SCALE,
  PDF_DPI_FACTOR,
  isPdfRenderCancellation,
  maxFullPageSharpRasterScale,
  basePageRasterScale,
  pdfRasterPixelBudget,
  MIN_BASE_PAGE_RASTER_SCALE,
  maxRasterScaleForPage,
  pdfDevicePixelRatioForBaseScale,
  qualityLabel,
  roundMetric,
} from "./pdf-render-math";

describe("PDF render math", () => {
  it("rounds metrics to two decimals", () => {
    expect(roundMetric(1.234)).toBe(1.23);
    expect(roundMetric(1.236)).toBe(1.24);
  });

  it("labels raster quality ratios", () => {
    expect(qualityLabel(1)).toBe("native-or-better");
    expect(qualityLabel(0.75)).toBe("good");
    expect(qualityLabel(0.74)).toBe("upscaled");
  });

  it("detects PDF.js render cancellations", () => {
    expect(
      isPdfRenderCancellation({ name: "RenderingCancelledException" }),
    ).toBe(true);
    expect(isPdfRenderCancellation({ name: "OtherError" })).toBe(false);
    expect(isPdfRenderCancellation(null)).toBe(false);
  });

  it("uses capped HiDPI below the adaptive threshold", () => {
    expect(pdfDevicePixelRatioForBaseScale(2, 3)).toBe(
      MAX_PDF_DEVICE_PIXEL_RATIO,
    );
    expect(pdfDevicePixelRatioForBaseScale(2, 1.5)).toBe(1.5);
  });

  it("drops to DPR 1 at and above the adaptive threshold", () => {
    expect(pdfDevicePixelRatioForBaseScale(ADAPTIVE_DPR_THRESHOLD, 2)).toBe(1);
    expect(pdfDevicePixelRatioForBaseScale(14, 2)).toBe(1);
  });

  it("caps raster scale by page edge, DPI factor, and DPR", () => {
    const dpr = 2;
    expect(maxRasterScaleForPage(612, 792, dpr)).toBeCloseTo(
      MAX_BITMAP_PX / (792 * PDF_DPI_FACTOR * dpr),
    );
  });

  it("caps raster scale at the global maximum for small pages", () => {
    expect(maxRasterScaleForPage(100, 100, 1)).toBe(MAX_RASTER_SCALE);
  });

  it("falls back when full-page sharp bitmap dimensions are invalid", () => {
    expect(maxFullPageSharpRasterScale(0, 100, 2, 2)).toBe(2);
  });

  it("stops the full-page raster at the detail-tile threshold", () => {
    expect(MAX_FULL_PAGE_SHARP_RASTER_SCALE).toBe(2.5);
    expect(maxFullPageSharpRasterScale(500, 500, 1, 2)).toBe(
      MAX_FULL_PAGE_SHARP_RASTER_SCALE,
    );
  });

  it("keeps full-page sharp bitmaps under the pixel budget", () => {
    const naturalW = 3000;
    const naturalH = 2000;
    const dpr = 1;
    const rasterScale = maxFullPageSharpRasterScale(naturalW, naturalH, dpr, 1);
    expect(rasterScale).toBeLessThanOrEqual(MAX_FULL_PAGE_SHARP_RASTER_SCALE);
    expect(
      naturalW * naturalH * dpr * dpr * rasterScale * rasterScale,
    ).toBeCloseTo(MAX_FULL_PAGE_SHARP_BITMAP_PIXELS);
  });

  it("caps the retained page canvas by area, with a floor", () => {
    expect(basePageRasterScale(816, 1056, 1, 2, 8_000_000)).toBe(2);
    const sheetScale = basePageRasterScale(3456, 2304, 2, 2, 4_000_000);
    expect(3456 * 2304 * (sheetScale * 2) ** 2).toBeCloseTo(4_000_000);
    expect(basePageRasterScale(100_000, 100_000, 2, 2, 4_000_000)).toBe(
      MIN_BASE_PAGE_RASTER_SCALE,
    );
    expect(basePageRasterScale(0, 100, 1, 2, 4_000_000)).toBe(2);
  });

  it("gives touch devices the smaller canvas budget", () => {
    expect(pdfRasterPixelBudget(true).basePixels).toBeLessThan(
      pdfRasterPixelBudget(false).basePixels,
    );
    expect(pdfRasterPixelBudget(true).sharpPixels).toBeLessThan(16_777_216);
  });
});
