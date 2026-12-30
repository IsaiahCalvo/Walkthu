import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

/**
 * Work made with no connection that the server then refused: the owner took
 * the share away, made it view only, or locked the document meanwhile. It
 * used to go from the page with no word (KAL-1018). Many are refused in one
 * go, so they are counted and told once, by a toast that stands also when the
 * document itself leaves the screen.
 */
const SETTLE_MS = 800;
const NO_LONGER_ALLOWED = /unavailable|walkthrough not found/i;

let count = 0;
let why = "";
let timer: ReturnType<typeof setTimeout> | undefined;

export function tellWorkRefused(reason: string) {
  count += 1;
  if (/locked/i.test(reason)) why = ", because this document is locked";
  else if (NO_LONGER_ALLOWED.test(reason)) why = ", because you can’t edit this document any more";
  clearTimeout(timer);
  timer = setTimeout(() => {
    const what = count === 1 ? "1 change made with no connection wasn’t" : `${count} changes made with no connection weren’t`;
    showToast(`${what} saved${why}.`);
    count = 0;
    why = "";
  }, SETTLE_MS);
}
