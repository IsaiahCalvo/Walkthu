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
  avoid?: (Box | null)[];
  dock?: null;
  preferBelow?: boolean;
  bounds: Box;
  barWidth: number;
  barHeight: number;
}): { left: number; top: number; side: "above" | "below" | "left" | "right" } | null;
/** `area`, cut to the free side of an open panel when the bar must lie over it: as little of the panel as can be. */
export function leastOverPanel(area: Box, clear: Box, width: number): Box;
/** `area`, or as far as the window when a bar this wide has no room in it. */
export function overTheRails(area: Box, width: number, windowWidth: number): Box;
/** The next text size up (`dir` 1) or down (-1), in points; stays at the ends. */
export function stepFontSize(size: number, dir: 1 | -1): number;
/** Drops buttons (data-tight on the bar) until it fits `room`; returns the steps taken. */
export function fitSelectionQuickBar(bar: HTMLElement, room: number): number;
