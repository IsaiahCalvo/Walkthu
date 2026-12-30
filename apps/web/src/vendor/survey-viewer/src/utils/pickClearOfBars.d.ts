// Walkthru's types for Survey's pickClearOfBars.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Box = { left: number; top: number; right: number; bottom: number };
export const PICK_CLEAR_GAP: number;
export const PICK_CLEAR_WAIT_MS: number;
export function scrollToClear(box: Box | null, area: Box | null, gap?: number): { left: number; top: number };
export function boxRound(rects: readonly (Box | null | undefined)[]): Box | null;
