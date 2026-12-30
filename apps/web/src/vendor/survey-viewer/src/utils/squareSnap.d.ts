// Walkthru's types for Survey's squareSnap.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SquarePointer = { unitsPerPx?: number; coarse?: boolean };
export type SquareGuideLine = { x1: number; y1: number; x2: number; y2: number };
export type SquareGate = { open: boolean };
export const SQUARE_SNAP_PX: number;
export const SQUARE_SNAP_COARSE_PX: number;
export const SQUARE_SNAP_MAX_SHARE: number;
export const SQUARE_GUIDE_STROKE_PX: number;
export function squareSnapReach(width: number, height: number, options?: SquarePointer): number;
export function isNearSquare(width: number, height: number, options?: SquarePointer): boolean;
export function createSquareSnapGate(options: SquarePointer & { width: number; height: number; corner?: boolean }): SquareGate;
export function snapToSquare(options: SquarePointer & {
  width: number;
  height: number;
  affectsX?: boolean;
  affectsY?: boolean;
  heldX?: boolean;
  heldY?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  gate?: SquareGate | null;
}): { width: number; height: number; square: boolean };
export function snapDrawToSquare<P extends { x: number; y: number }>(
  start: { x: number; y: number },
  point: P,
  options?: SquarePointer & { pageWidth?: number; pageHeight?: number },
): { point: P; square: boolean };
export function squareGuide(
  box: { left: number; top: number; width: number; height: number; angle?: number },
  corner?: string,
  mirrored?: boolean,
): SquareGuideLine;
