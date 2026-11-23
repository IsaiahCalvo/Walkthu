export function turnPoint(
  point: { x: number; y: number },
  center: { x: number; y: number },
  angle: number,
) {
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians),
    sin = Math.sin(radians);
  const x = point.x - center.x,
    y = point.y - center.y;
  return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
}

// Survey snapGuides.js, snapRotationDegrees. Alt bypasses both magnets.
export function snapRotationDegrees(
  angle: number,
  shift = false,
  free = false,
  magnet = true,
) {
  if (free) return angle;
  if (shift) return Math.round(angle / 15) * 15;
  const right = Math.round(angle / 90) * 90;
  // The snapping switch (Shift+S) drops the right-angle magnet only.
  return magnet && Math.abs(angle - right) <= 4 ? right : Math.round(angle);
}
