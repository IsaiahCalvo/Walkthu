/**
 * Runs `retry` now and then while the page is in view and the browser says it
 * is online.
 *
 * A save that failed on a stall, not on a lost connection, is kept on the
 * device, but the "online" event that sends it again never comes: the browser
 * was online all along (Walkthu #1002). `retry` decides if anything waits.
 */
export const RETRY_WHILE_ONLINE_MS = 20_000;

export function retryWhileOnline(retry: () => void): () => void {
  const run = () => {
    if (document.visibilityState === "hidden") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    retry();
  };
  const timer = window.setInterval(run, RETRY_WHILE_ONLINE_MS);
  document.addEventListener("visibilitychange", run);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", run);
  };
}
