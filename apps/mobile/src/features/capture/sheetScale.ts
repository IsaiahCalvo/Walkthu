/**
 * Survey's scale slider (MobileToolSheetControls fractionOf): each preset is
 * one equal step along the track, and a value between two presets sits
 * between them, so a typed 40 or a cloud's 2.5 still places the thumb.
 */
export function fractionOfStops(stops: readonly number[], value: number): number | null {
  const sorted = [...new Set(stops)].sort((a, b) => a - b);
  if (!Number.isFinite(value) || sorted.length < 2) return null;
  const last = sorted.length - 1;
  if (value <= sorted[0]!) return 0;
  if (value >= sorted[last]!) return 1;
  for (let i = 0; i < last; i++) {
    const a = sorted[i]!, b = sorted[i + 1]!;
    if (value >= a && value <= b) return (i + (value - a) / (b - a)) / last;
  }
  return null;
}

/** The preset a fraction of the track snaps to. */
export function stopAt(stops: readonly number[], fraction: number): number {
  const sorted = [...new Set(stops)].sort((a, b) => a - b);
  const last = sorted.length - 1;
  return sorted[Math.min(last, Math.max(0, Math.round(fraction * last)))]!;
}
