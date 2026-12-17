export type AxisSnapConfig = { snapRatio: number; freeRatio: number; minTravel: number };
export const WHEEL_AXIS_SNAP: Readonly<AxisSnapConfig>;
export const DRAG_AXIS_SNAP: Readonly<AxisSnapConfig>;
export const AXIS_SNAP_DECAY: number;
export const AXIS_SNAP_RESET_MS: number;
export type AxisSnap = {
  step(dx: number, dy: number, now?: number): { dx: number; dy: number };
  release(vx: number, vy: number): { vx: number; vy: number };
  axis(): "vertical" | "horizontal" | "free";
  reset(): void;
};
export function createAxisSnap(config?: AxisSnapConfig): AxisSnap;
export function limitHorizontalDelta(delta: number, scrollLeft: number, range: { lo: number; hi: number; fits?: boolean }): number;
