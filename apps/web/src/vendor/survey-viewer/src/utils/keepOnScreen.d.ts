// Walkthru's types for Survey's keepOnScreen.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const KEEP_ON_SCREEN_SELECTOR: string;
export type KeepOnScreenFit = { dx: number; dy: number; maxHeight: number | null; maxWidth: number | null };
type Sides = { left?: number; top?: number; right?: number; bottom?: number };
/** How close to the window's sides: one number, one each, or asked at every fit. */
export type KeepOnScreenEdge = number | Sides | (() => number | Sides);
export function keepOnScreenFit(box: {
  rect: { left: number; top: number; width: number; height: number };
  scrollHeight?: number;
  viewportWidth: number;
  viewportHeight: number;
  edge?: KeepOnScreenEdge;
}): KeepOnScreenFit;
export function fitElement(el: HTMLElement, options?: { edge?: KeepOnScreenEdge }): void;
export function installKeepOnScreen(options?: { root?: HTMLElement | null; edge?: KeepOnScreenEdge }): () => void;
