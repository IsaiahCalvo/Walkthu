// Walkthru's types for Survey's selectionHandleVisibility.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const CORNER_RESIZE_HANDLES: string[];
export const SIDE_RESIZE_HANDLES: string[];
export const ALL_RESIZE_HANDLES: string[];
export function getAdaptiveSelectionHandleSpec(options: {
  bboxWidth: number;
  bboxHeight: number;
  inverseScale: number;
  padding?: number;
  alwaysAllHandles?: boolean;
  phone?: boolean;
}): {
  resizeHandles: string[];
  tier: "all" | "corners" | "single";
  rotationOffset: number;
  edgeHandleShape: "pill" | "dot";
  edgeDotOutset: { x: number; y: number };
};
export function getSelectionHandleVisualMetrics(inverseScale: number, options?: { phone?: boolean }): { cornerR: number; minGap: number };
export function loneGrabberOutset(options: { boxWidth: number; boxHeight: number; cornerR: number; minGap?: number }): number;
