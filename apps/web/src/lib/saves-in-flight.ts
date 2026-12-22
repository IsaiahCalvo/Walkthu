/**
 * Saves on their way to the server, per walk: sent and not answered yet, or in
 * line behind one that is. They are in no outbox (a change goes there only
 * when its save fails), so without this the save status read "Up to date"
 * while drawn marks still waited their turn on a slow connection.
 */

/** Sent on window when a walk's first save starts and when its last one ends. */
export const SAVES_IN_FLIGHT_EVENT = "walkthru:saves-in-flight";

const inFlight = new Map<string, number>();

function change(walkthroughId: string, by: 1 | -1) {
  const before = inFlight.get(walkthroughId) ?? 0;
  const after = Math.max(0, before + by);
  if (after === 0) inFlight.delete(walkthroughId);
  else inFlight.set(walkthroughId, after);
  if ((before === 0) !== (after === 0) && typeof window !== "undefined") {
    window.dispatchEvent(new Event(SAVES_IN_FLIGHT_EVENT));
  }
}

export function savesInFlight(walkthroughId: string): number {
  return inFlight.get(walkthroughId) ?? 0;
}

export function beginSaveInFlight(walkthroughId: string) {
  change(walkthroughId, 1);
}

export function endSaveInFlight(walkthroughId: string) {
  change(walkthroughId, -1);
}

/** Counts `save` from now until it settles. */
export async function whileSaving<T>(walkthroughId: string, save: () => Promise<T>): Promise<T> {
  beginSaveInFlight(walkthroughId);
  try {
    return await save();
  } finally {
    endSaveInFlight(walkthroughId);
  }
}
