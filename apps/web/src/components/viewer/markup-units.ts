/**
 * Marks store width in page px (1 px = 0.75 pt, the exported PDF's rule).
 * The bar shows and takes points, as Survey's does, so "3 pt" here is the
 * same line as Survey's 3 pt.
 */
export const PT_PER_PAGE_PX = 0.75;
export const pagePxToPt = (px: number) => Math.round(px * PT_PER_PAGE_PX * 10) / 10;
export const ptToPagePx = (pt: number) => Math.round((pt / PT_PER_PAGE_PX) * 1000) / 1000;
