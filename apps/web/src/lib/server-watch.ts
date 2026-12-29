import { useSyncExternalStore } from "react";
import { getPublicSupabaseEnv } from "@/lib/env";
import { canReachServer, createServerWatch } from "@/vendor/survey-home/serverReachable.js";

/**
 * Survey's serverWatch. The browser client's requests report to it, so a Wi-Fi
 * with no internet, or a server that is down, no longer reads as connected.
 */
export const serverWatch = createServerWatch({
  check: () => canReachServer(getPublicSupabaseEnv().url, { timeoutMs: 5_000 }),
});

// Back on a network: ask now, not at the next try.
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (serverWatch.isGone()) void serverWatch.ask();
  });
}

function onNetworkChange(tell: () => void) {
  window.addEventListener("online", tell);
  window.addEventListener("offline", tell);
  return () => {
    window.removeEventListener("online", tell);
    window.removeEventListener("offline", tell);
  };
}

// A Wi-Fi that was up with no internet behind it says nothing when the internet
// returns. Everything that waits for the browser's "online" is told here, so
// waiting work goes up at once and not at its next timer. Not twice: the
// browser's own event, just before, told them already.
const TOLD_MS = 2_000;
if (typeof window !== "undefined") {
  let toldAt = -Infinity;
  let gone = false;
  window.addEventListener("online", () => { toldAt = Date.now(); });
  serverWatch.subscribe(() => {
    const back = gone && !serverWatch.isGone();
    gone = serverWatch.isGone();
    if (back && navigator.onLine !== false && Date.now() - toldAt > TOLD_MS) window.dispatchEvent(new Event("online"));
  });
}

/** False with no connection, and while the server doesn't answer. */
export const serverReached = () => navigator.onLine !== false && !serverWatch.isGone();

/** Tells of every change to `serverReached`. */
export function subscribeServerReached(tell: () => void) {
  const stops = [onNetworkChange(tell), serverWatch.subscribe(tell)];
  return () => stops.forEach((stop) => stop());
}

export function useServerReached(): boolean {
  return useSyncExternalStore(subscribeServerReached, serverReached, () => true);
}
