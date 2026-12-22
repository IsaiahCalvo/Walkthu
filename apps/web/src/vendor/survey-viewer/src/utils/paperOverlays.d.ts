// Walkthru's types for Survey's paperOverlays.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const PAPER_OVERLAY_ATTR: string;
export const PAPER_OVERLAY_EVENT: string;
export const PAPER_LAYER_COUNT: number;
export const PAPER_NONE: string;
export type PaperLayer = {
  img: string;
  w: number;
  wp?: number;
  h: number;
  hp?: number;
  x?: number;
  xp?: number;
  y?: number;
  yp?: number;
  repeat: "repeat" | "repeat-x" | "repeat-y" | "no-repeat";
};
export type PaperKind = Readonly<{ id: string; label: string; layers: ReadonlyArray<PaperLayer> }>;
export type PaperGroup = Readonly<{ id: string; label: string; kinds: ReadonlyArray<PaperKind> }>;
export const PAPER_OVERLAY_GROUPS: ReadonlyArray<PaperGroup>;
export const PAPER_OVERLAY_KINDS: ReadonlyArray<PaperKind>;
export function paperOverlayKind(id: string | null | undefined): PaperKind;
export function paperOverlayVars(id: string): Record<string, string>;
export function getPaperOverlay(): string;
export function applyPaperOverlay(id: string, root?: HTMLElement | null): void;
export function setPaperOverlay(id: string, options?: { root?: HTMLElement | null }): string;
