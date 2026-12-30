// Walkthru's types for Survey's moveGripRoom.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };
export type HandlePairPlace = { above: boolean; edge: Point; rotate: Point | null; move: Point | null };
export const HANDLE_PAIR_SPOTS: ReadonlyArray<{ above: boolean; slide: number; out?: number }>;
export function handlePairGap(options?: { inverseScale?: number; handleScale?: number }): number;
export function handlePairPlaces(options: {
  top: Point;
  bottom: Point;
  offset: number;
  gap: number;
  rotate?: boolean;
  move?: boolean;
}): HandlePairPlace[];
export function counterGripPlaces(options: {
  centre: Point;
  rotate: Point;
  gap: number;
  clearance: number;
}): Array<{ rotate: Point; move: Point }>;
export function pickHandlePairPlace(options: {
  places: ReadonlyArray<{ rotate: Point | null; move: Point | null }>;
  current?: number;
  radius?: number;
  toScreen?: (point: Point) => Point;
  spotFree: (x: number, y: number, radius: number) => boolean;
}): number;
