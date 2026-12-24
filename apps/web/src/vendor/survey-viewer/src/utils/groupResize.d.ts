// Walkthru's types for Survey's groupResize.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export function isSideways(angle: number): boolean;
export function mirroredMemberAngle(angle: number, sx: number, sy: number, frameAngle?: number): number;
export function resolveGroupResizeScale(options: {
  handleId: string;
  sx: number;
  sy: number;
  keepProportions?: boolean;
  minScaleX?: number;
  minScaleY?: number;
}): { sx: number; sy: number };
export function groupResizeMinimumScale(
  boxes: ReadonlyArray<{ width: number; height: number }>,
  minSize?: number,
): { minScaleX: number; minScaleY: number };
