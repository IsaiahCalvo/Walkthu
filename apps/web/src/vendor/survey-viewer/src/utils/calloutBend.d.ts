// Walkthru's types for Survey's calloutBend.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };
export const CALLOUT_LEG: number;
export function calloutBend(box: Box, tip: Point, unit?: number): Point | null;
export function bendFollowsBox(box: Box, tip: Point, knee: Point | null | undefined, unit?: number): boolean;
export function bendAfterChange(
  before: { box: Box; tip: Point; knee: Point },
  after: { box: Box; tip: Point },
  unit?: number,
): Point;
