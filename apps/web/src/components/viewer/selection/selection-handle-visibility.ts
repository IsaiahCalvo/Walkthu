// Computes which selection handles to show, and at what size, based on the
// selected bbox and the current zoom. Ported from Survey's
// selectionHandleVisibility.js.
//
// Sizes scale by sqrt(inverseScale) so handles stay visually constant across
// zoom; the tier logic intentionally uses the RAW inverseScale so crowded
// handles still hide as you zoom out (the visual-size clamp lives at the
// call site — see clampInverseScale).

import { HANDLE_RADIUS } from "./handle-style";
import type { ResizeHandleId } from "./selection-transform-math";

export const CORNER_RESIZE_HANDLES: ResizeHandleId[] = ["tl", "tr", "bl", "br"];
export const SIDE_RESIZE_HANDLES: ResizeHandleId[] = ["mt", "mb", "ml", "mr"];
export const ALL_RESIZE_HANDLES: ResizeHandleId[] = [
  ...CORNER_RESIZE_HANDLES,
  ...SIDE_RESIZE_HANDLES,
];

const BOTTOM_RIGHT_ONLY: ResizeHandleId[] = ["br"];

export type SelectionHandleVisualMetrics = {
  scale: number;
  cornerR: number;
  cornerStrokeWidth: number;
  hPillW: number;
  hPillH: number;
  vPillW: number;
  vPillH: number;
  pillRx: number;
  rotationR: number;
  rotationIconSize: number;
  minGap: number;
};

export type SelectionHandleTier = "all" | "corners" | "single";

export type AdaptiveSelectionHandleSpec = {
  resizeHandles: ResizeHandleId[];
  tier: SelectionHandleTier;
  rotationOffset: number;
};

function safePositiveNumber(value: number, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

export function getSelectionHandleVisualMetrics(
  inverseScale: number,
): SelectionHandleVisualMetrics {
  const inv = safePositiveNumber(inverseScale, 1);
  const is = Math.sqrt(inv);
  return {
    scale: is,
    cornerR: HANDLE_RADIUS * is,
    cornerStrokeWidth: 1 * is,
    hPillW: 28 * is,
    hPillH: 8 * is,
    vPillW: 8 * is,
    vPillH: 28 * is,
    pillRx: 4 * is,
    rotationR: 10 * is,
    rotationIconSize: 14 * is,
    minGap: 4 * is,
  };
}

export function getAdaptiveSelectionHandleSpec({
  bboxWidth,
  bboxHeight,
  inverseScale,
  padding = 2,
}: {
  bboxWidth: number;
  bboxHeight: number;
  inverseScale: number;
  padding?: number;
}): AdaptiveSelectionHandleSpec {
  const width = Math.max(0, Number(bboxWidth) || 0);
  const height = Math.max(0, Number(bboxHeight) || 0);
  const pad = Math.max(0, Number(padding) || 0);
  const metrics = getSelectionHandleVisualMetrics(inverseScale);

  const boxW = width + pad * 2;
  const boxH = height + pad * 2;

  const cornersFit =
    boxW >= metrics.cornerR * 2 + metrics.minGap &&
    boxH >= metrics.cornerR * 2 + metrics.minGap;

  const allFit =
    cornersFit &&
    boxW >= metrics.cornerR * 2 + metrics.hPillW + metrics.minGap * 2 &&
    boxH >= metrics.cornerR * 2 + metrics.vPillH + metrics.minGap * 2;

  const resizeHandles = allFit
    ? ALL_RESIZE_HANDLES
    : cornersFit
      ? CORNER_RESIZE_HANDLES
      : BOTTOM_RIGHT_ONLY;

  const topHandleHalfHeight = allFit ? metrics.hPillH / 2 : metrics.cornerR;
  const rotationOffset = Math.max(
    36,
    metrics.rotationR + topHandleHalfHeight + metrics.minGap,
  );

  return {
    resizeHandles,
    tier: allFit ? "all" : cornersFit ? "corners" : "single",
    rotationOffset,
  };
}
