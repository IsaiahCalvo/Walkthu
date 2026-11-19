export type LinePoint = { x: number; y: number };
export function getMidpoint(start: LinePoint, end: LinePoint): LinePoint;
export function getControlPoint(
  start: LinePoint,
  end: LinePoint,
  midpoint: LinePoint,
): LinePoint;
export function getPointOnCurve(
  start: LinePoint,
  end: LinePoint,
  midpoint: LinePoint,
  t: number,
): LinePoint;
export function getCurvedPath(
  start: LinePoint,
  end: LinePoint,
  midpoint: LinePoint,
): string;
export function shouldSnapToLinear(
  midpoint: LinePoint,
  start: LinePoint,
  end: LinePoint,
  threshold?: number,
): boolean;
