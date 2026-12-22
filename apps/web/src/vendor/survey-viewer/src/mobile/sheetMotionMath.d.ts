// Walkthru's types for Survey's sheetMotionMath.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const SHEET_DISMISS_DY: number;
export const SHEET_DISMISS_VY: number;
export const SHEET_OPEN_MS: number;
export const SHEET_OPEN_EASING: string;
export const SHEET_CLOSE_MS: number;
export const SHEET_CLOSE_EASING: string;
export const SHEET_DETENT_STANDARD: 0;
export const SHEET_DETENT_FULL: 1;
export const SHEET_PROJECT_MS: number;
export const SHEET_EXPAND_DY: number;
export const SHEET_SPRING_OMEGA: number;
export const SHEET_SPRING_MIN_MS: number;
export const SHEET_SPRING_MAX_MS: number;
export const SHEET_SWAP_MS: number;
export const SHEET_SLOP_PX: number;
export const SHEET_VELOCITY_STALE_MS: number;
export function springKeyframes(
  from: number,
  to: number,
  velocity?: number,
  options?: { omega?: number; min?: number },
): { frames: Keyframe[]; points: Array<{ y: number; offset: number }>; ms: number };
export function chooseSheetRelease(
  drag: { start: 0 | 1; top: number; topStandard: number; topFull: number },
  vy: number,
  expandable: boolean,
): "close" | 0 | 1;
