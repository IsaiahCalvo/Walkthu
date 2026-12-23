// Walkthru's types for Survey's boxDragMove.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const BOX_MOVE_GRIP_PX: number;
export const BOX_MOVE_GRIP_ICON_PX: number;
export const BOX_MOVE_GRIP_PHONE_PX: number;
export const BOX_MOVE_GRIP_PHONE_ICON_PX: number;
export const BOX_MOVE_GRIP_OFFSET_PX: number;
export const BOX_MOVE_GRIP_HIT_PX: number;
export function boxDragMoveKind(inputKind: string): "grip" | "zone";
export function boxMoveGripPlacement(
  zone: { left: number; top: number; width: number; height: number; angle?: number; cx?: number; cy?: number } | null,
  options?: {
    inverseScale?: number;
    handleScale?: number;
    sizePx?: number;
    iconPx?: number;
    offsetPx?: number;
    hitPx?: number;
    above?: boolean;
  },
): { cx: number; cy: number; r: number; icon: number; hit: number; anchorY: number } | null;
