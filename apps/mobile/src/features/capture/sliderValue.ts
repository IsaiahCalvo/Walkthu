/** Where a touch at `x` along a `width` track lands, snapped to `step`. */
export function sliderValue(x: number, width: number, min: number, max: number, step = 0) {
  const ratio = width > 0 ? Math.min(1, Math.max(0, x / width)) : 0;
  const raw = min + ratio * (max - min);
  if (!(step > 0)) return raw;
  return Math.min(max, Math.max(min, Math.round((raw - min) / step) * step + min));
}
