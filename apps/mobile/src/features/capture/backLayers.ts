// Android Back on the plan screen, as Survey's useBackLayer
// (src/utils/backNavigation.js): Back closes the newest layer first, in this
// order: a menu or card, then the top sheet, then the Pages drawer, then the
// selection, then the open tool, and only then leaves the document.
// Each layer closes through the same path as a tap outside it, so a typed
// draft is kept the same way.

export type BackLayer = {
  /** A name for tests and logs. */
  name: string;
  open: boolean;
  close: () => void;
};

/** The layer Back closes now: the first open one, as listed topmost first. */
export function topBackLayer(layers: readonly BackLayer[]): BackLayer | null {
  for (const layer of layers) if (layer.open) return layer;
  return null;
}

/**
 * Runs one Back press: closes the top layer, or else leaves the document.
 * Always handled, so Android never sends the app to the background from the
 * plan screen.
 */
export function runBack(layers: readonly BackLayer[], leave: () => void): string {
  const top = topBackLayer(layers);
  if (top) {
    top.close();
    return top.name;
  }
  leave();
  return "leave";
}
