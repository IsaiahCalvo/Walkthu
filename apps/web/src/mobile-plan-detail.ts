export type Detail = { left: number; top: number; width: number; height: number; pixels: number };

// The full sheet can be tens of megapixels. Render the visible crop at native
// display density, bounded independently of the zoom and PDF paper size.
export function detailCanvas(detail: Detail, width: number, height: number) {
  const { left, top, width: w, height: h, pixels } = detail;
  if (![left, top, w, h, pixels, width, height].every(Number.isFinite)
    || left < 0 || top < 0 || w <= 0 || h <= 0 || left + w > 1.000001 || top + h > 1.000001 ||
    pixels < 1 || width < 1 || height < 1) throw new Error("Invalid PDF detail");
  const ratio = Math.min(pixels / width, 3072 / (width * w), 3072 / (height * h),
    Math.sqrt(5_000_000 / (width * height * w * h)));
  return {
    ratio, x: left * width * ratio, y: top * height * ratio,
    width: Math.ceil(width * w * ratio), height: Math.ceil(height * h * ratio), aspect: width / height,
  };
}
