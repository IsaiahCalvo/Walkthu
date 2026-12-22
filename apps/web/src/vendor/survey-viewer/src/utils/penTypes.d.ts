// Walkthru's types for Survey's penTypes.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
/** A stroke point with what the pointer said there: time (ms), pressure, pointer type and tilt. */
export type PenInputPoint = {
  x: number;
  y: number;
  t?: number;
  p?: number;
  k?: string;
  tiltX?: number;
  tiltY?: number;
};

export function proPressureFactor(pressure: number): number;
export function proSpeedFactor(speed: number): number;
export function calligraphyFactor(angleDeg: number): number;
export function smoothPenInputPoints<P extends PenInputPoint>(points: ReadonlyArray<P>, passes?: number): P[];
export function penWidthFactors(
  points: ReadonlyArray<PenInputPoint>,
  type: string | null | undefined,
  width?: number,
): number[] | null;
