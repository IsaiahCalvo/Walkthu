// Walkthru's types for Survey's selectionQuickBar.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Box = { left: number; top: number; right: number; bottom: number };
export const QUICK_BAR_MARGIN: number;
export function selectionKeepOut(options?: {
  handles?: { rect: Box; centre: { x: number; y: number } | null; pill?: boolean }[];
  extra?: Box[];
}): { keepOut: Box[]; preferBelow: boolean };
export function computeSelectionQuickBarPosition(options: {
  selectionRect: Box | null;
  keepOut?: Box[];
  dock?: null;
  preferBelow?: boolean;
  bounds: Box;
  barWidth: number;
  barHeight: number;
}): { left: number; top: number; side: "above" | "below" | "left" | "right" } | null;
