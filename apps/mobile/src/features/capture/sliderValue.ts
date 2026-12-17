/** Where a touch at `x` along a `width` track lands, snapped to `step`. */
export function sliderValue(x: number, width: number, min: number, max: number, step = 0) {
  const ratio = width > 0 ? Math.min(1, Math.max(0, x / width)) : 0;
  const raw = min + ratio * (max - min);
  if (!(step > 0)) return raw;
  return Math.min(max, Math.max(min, Math.round((raw - min) / step) * step + min));
}

/** The slider's inset: its track starts 14pt in from each side (PlanSlider's padding). */
export const SLIDER_INSET = 14;

/** A touch at window `pageX` as a distance along the track of a slider whose left edge is at `left`. */
export function trackX(pageX: number, left: number) {
  return pageX - left - SLIDER_INSET;
}
