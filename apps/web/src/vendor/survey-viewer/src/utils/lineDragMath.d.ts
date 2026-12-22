import type { LinePoint } from "./lineGeometry";
export function deriveMidpointFromPointer(
  start: LinePoint,
  current: LinePoint,
  original: LinePoint,
): LinePoint;
export function resolveMidpointHandlePosition(
  start: LinePoint,
  end: LinePoint,
  midpoint?: LinePoint | null,
): LinePoint;
export function midpointForCurveHandle(
  start: LinePoint,
  end: LinePoint,
  handle: LinePoint,
): LinePoint;
export function shouldRevertEndpointCurve(
  midpoint: LinePoint | null | undefined,
  start: LinePoint,
  end: LinePoint,
  threshold?: number,
): boolean;
