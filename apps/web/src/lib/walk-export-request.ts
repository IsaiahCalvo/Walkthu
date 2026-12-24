// "Export" on a document's tab: the document comes to the front and opens its
// own Share and export menu (viewer-share-menu.tsx). The ask waits here for a
// document whose viewer is not up yet, for half a minute at most.

const WAIT_MS = 30_000;

let waiting: { walkthroughId: string; at: number } | null = null;
const listeners = new Set<() => void>();

export function askForWalkExport(walkthroughId: string) {
  waiting = { walkthroughId, at: Date.now() };
  for (const listener of [...listeners]) listener();
}

/** True once for the document that was asked for. */
export function takeWalkExportAsk(walkthroughId: string): boolean {
  if (!waiting || waiting.walkthroughId !== walkthroughId) return false;
  const fresh = Date.now() - waiting.at < WAIT_MS;
  waiting = null;
  return fresh;
}

export function onWalkExportAsked(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
