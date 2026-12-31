// Safari ends what is on its way as soon as a page is asked to go, and the page
// still runs for a moment. To the code that looks like an upload that failed, so
// it took the kept plan away, and the next open had nothing to finish (KAL-1054).

/** How long a page may still run after it was asked to go: a slow answer of the next one. */
const GOING_MS = 8000;

let askedAt = Number.NEGATIVE_INFINITY;
if (typeof window !== "undefined") {
  const asked = () => {
    askedAt = Date.now();
  };
  window.addEventListener("beforeunload", asked, true);
  window.addEventListener("pagehide", asked, true);
  window.addEventListener("pageshow", () => {
    askedAt = Number.NEGATIVE_INFINITY;
  }, true);
}

/**
 * Before what a failed upload left is thrown away: on a page that is going,
 * this holds until the page is gone, or the person has plainly stayed.
 */
export async function pageStays(): Promise<void> {
  const left = askedAt + GOING_MS - Date.now();
  if (left > 0) await new Promise((done) => setTimeout(done, left));
}
