// Walkthru's types for Survey's ruler.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type RulerPlace = { cx: number; cy: number; angle: number; length: number };
export type RulerPoint = { x: number; y: number };
export type RulerEdge = {
  a: RulerPoint;
  b: RulerPoint;
  dir: RulerPoint;
  /** Points away from the ruler. */
  normal: RulerPoint;
};
export const RULER_WIDTH: number;
export const RULER_REACH: number;
export const RULER_SNAP_DEG: number;
export const RULER_SNAP_WITHIN: number;
export function isRulerOn(): boolean;
export function setRulerOn(next: boolean): void;
export function toggleRuler(): void;
export function getRulerPlace(): RulerPlace | null;
export function setRulerPlace(next: RulerPlace | null): void;
export function useRulerOn(): boolean;
export function useRulerPlace(): RulerPlace | null;
export function settleAngle(deg: number): number;
export function readoutAngle(deg: number): number;
export function rulerEdges(r: RulerPlace | null, width?: number): RulerEdge[];
export function rulerEdgeNear(
  r: RulerPlace | null,
  x: number,
  y: number,
  options?: { reach?: number; width?: number },
): RulerEdge | null;
export function projectOntoEdge(edge: RulerEdge, x: number, y: number): RulerPoint;
export function startingPlace(
  rect: { left: number; top: number; width: number; height: number } | null | undefined,
): RulerPlace;
