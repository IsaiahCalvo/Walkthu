/**
 * Axis-aligned bounds of `{ x, y }` points in ONE pass — two minOf/maxOf pairs
 * would allocate two `.map()` arrays per axis over the same big point list.
 *
 * Returns null for an empty list. `coerce: true` reproduces the exact
 * expression the call sites already used — `Number(point?.x) || 0`, so NaN
 * (and only NaN, plus the zeroes it leaves alone) reads as 0.
 */
export const boundsOfPoints = (points, { coerce = false } = {}) => {
  const length = points?.length || 0;
  if (!length) return null;
  let minX = Infinity; let minY = Infinity;
  let maxX = -Infinity; let maxY = -Infinity;
  for (let index = 0; index < length; index += 1) {
    const point = points[index];
    const rawX = Number(point?.x);
    const rawY = Number(point?.y);
    const x = coerce ? (rawX || 0) : rawX;
    const y = coerce ? (rawY || 0) : rawY;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
};
