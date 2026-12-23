// Walkthru's types for Survey's pageAnchoredControls.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const PAGE_CONTROL_GAP_PX: number;
export const PAGE_CONTROL_EDGE_MARGIN_PX: number;
export const PAGE_CONTROL_LEADER_CLEARANCE_PX: number;
export const TEXT_DESCENDER_RATIO: number;
export type ControlArea = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
export function placeBesideMark(options: {
  mark: ControlArea;
  width: number;
  height: number;
  gap?: number;
  area?: ControlArea | null;
  avoid?: ReadonlyArray<{ a: Point; b: Point }>;
  avoidClearance?: number;
  keepSide?: string | null;
}): { left: number; top: number; side: string; span: { left: number; width: number } | null };
export function visibleAreaInHost(host: HTMLElement | null, margin?: number): ControlArea | null;
