// Walkthru's types for Survey's tabStripGlide.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type TabRect = { viewLeft: number; width: number; node: HTMLElement };
export type TabSnapshot = Map<string, TabRect>;
export function createTabStripGlide(strip: {
  tabs: string;
  keyOf: (node: HTMLElement) => string;
  closeButton: string;
  strip: string[];
}): {
  snapshotTabs(scroller: HTMLElement | null): TabSnapshot | null;
  cancelTabFlip(scroller: HTMLElement | null): void;
  playTabFlip(scroller: HTMLElement | null, before: TabSnapshot | null): void;
};
