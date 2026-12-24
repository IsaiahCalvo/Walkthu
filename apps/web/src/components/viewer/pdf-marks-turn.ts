import { whenViewersStill } from "@/vendor/survey-viewer/src/utils/viewerMotion.js";

/** Longest a page's marks wait for the viewer to be still. */
const STILL_WAIT_MS = 2_000;

let last: Promise<unknown> = Promise.resolve();

/**
 * Pictures of the PDF's own marks are made one page at a time, while the
 * viewer is still. Each needs every drawing step of its page sent over from
 * pdf.js: with the whole set on screen, all of them at once held up the rails
 * and the zoom for seconds (KAL-1002). Rejects like the work itself, and at
 * once for a page that has left the screen.
 */
export function inMarksTurn<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const mine = last.then(async () => {
    if (!signal?.aborted) await whenViewersStill({ maxMs: STILL_WAIT_MS });
    return work();
  });
  last = mine.catch(() => undefined);
  return mine;
}
