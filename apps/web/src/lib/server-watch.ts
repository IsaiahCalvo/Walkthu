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
