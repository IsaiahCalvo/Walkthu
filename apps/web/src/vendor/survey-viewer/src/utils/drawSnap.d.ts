// Walkthru's types for Survey's drawSnap.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SnapPoint = { x: number; y: number };
export type DrawSnapTarget = SnapPoint & {
  /** A finger or pen: the mark is drawn larger, clear of the fingertip. */
  coarse?: boolean;
  /** On the page's own drawing, not on another mark. */
  content?: boolean;
  kind?: "end" | "mid" | "on";
  segment?: readonly [number, number, number, number];
};
export type ContentSnap = (
  point: SnapPoint,
  tolPage: number,
  options: { onSegment: boolean },
) => (SnapPoint & { kind: "end" | "mid" | "on"; segment: readonly [number, number, number, number] }) | null;
export type DrawSnapOptions = {
  shiftKey?: boolean;
  endpointSnap?: boolean;
  candidates?: readonly SnapPoint[];
  tolPage?: number;
  stepDeg?: number;
  assistStepDeg?: number;
  angleAssistDeg?: number;
  coarse?: boolean;
  contentSnap?: ContentSnap | null;
};
export const TOUCH_ANGLE_ASSIST_DEG: number;
export function drawSnapEventOptions(
  event: { shiftKey?: boolean; pointerType?: string } | null,
  inverseScale: number,
): DrawSnapOptions;
export function resolveDrawSnap(
  anchor: SnapPoint | null,
  point: SnapPoint,
  options?: DrawSnapOptions,
): { point: SnapPoint; endpoint: DrawSnapTarget | null };
