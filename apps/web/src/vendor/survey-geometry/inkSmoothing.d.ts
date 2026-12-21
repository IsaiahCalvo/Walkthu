export function smoothInkCenterline<T extends { x: number; y: number }>(
  points: ReadonlyArray<T>,
): Array<{ x: number; y: number }>;
