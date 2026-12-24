// Walkthru's types for Survey's selectionBarDock.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Bounds = { left: number; top: number; right: number; bottom: number };
export const DOCKED_BAR_GAP: number;
export function isSelectionBarDocked(): boolean;
export function setSelectionBarDocked(next: boolean): void;
export function useSelectionBarDocked(): boolean;
export function dockedBarPosition(
  bounds: Bounds | null,
  barWidth: number,
  barHeight: number,
): { left: number; top: number; side: "docked" } | null;
