// Walkthru's types for Survey's keepOnScreen.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const KEEP_ON_SCREEN_SELECTOR: string;
export type KeepOnScreenFit = { dx: number; dy: number; maxHeight: number | null; maxWidth: number | null };
export function keepOnScreenFit(box: {
  rect: { left: number; top: number; width: number; height: number };
  scrollHeight?: number;
  viewportWidth: number;
  viewportHeight: number;
  edge?: number;
}): KeepOnScreenFit;
export function fitElement(el: HTMLElement, options?: { edge?: number }): void;
export function installKeepOnScreen(options?: { root?: HTMLElement | null; edge?: number }): () => void;
