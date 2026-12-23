// Which open walks draw and send their own waiting marks. The desktop app's
// background sender (send-waiting.ts) leaves those alone: the viewer has the
// marks on screen under a stand-in id and swaps them once they are saved.

const shown = new Set<string>();

/** The viewer took this walk's waiting marks on. It lasts until its tab closes. */
export function noteMarksShown(walkthroughId: string) {
  shown.add(walkthroughId);
}

export function isViewerOpen(walkthroughId: string): boolean {
  return window.__walkthroughPayloadRegistry?.has(walkthroughId) ?? false;
}

export function areMarksShown(walkthroughId: string): boolean {
  return shown.has(walkthroughId) && isViewerOpen(walkthroughId);
}
