// Walkthru's types for Survey's moveGripRoom.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Point = { x: number; y: number };
export const MOVE_GRIP_SIDE_PX: number;
export const MOVE_GRIP_SPOTS: ReadonlyArray<{ above: boolean; side: number }>;
export function pickMoveGripSpot(options: {
  points: Point[];
  rotate?: Point | null;
  radius?: number;
  spotFree: (x: number, y: number, radius: number) => boolean;
}): number;
