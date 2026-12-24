import { useEffect, useRef } from "react";

/** The least time between two reads, so switching windows back and forth stays cheap. */
export const READ_AGAIN_MS = 60_000;

/**
 * Runs `read` when the person comes back to this window and the last read is
 * over a minute old, so a file or a name another person or app changed shows
 * without a reload (Survey #2207, #2494, #2183, #2241). Survey and Plot do the
 * same. Offline it waits, and reads as soon as the internet is back.
 */
export function readAgainOnReturn(read: () => void, now: () => number = Date.now): () => void {
  let last = now();
  const readNow = () => {
    last = now();
    read();
  };
  const back = () => {
    if (document.visibilityState === "hidden" || navigator.onLine === false) return;
    if (now() - last >= READ_AGAIN_MS) readNow();
  };
  window.addEventListener("focus", back);
  window.addEventListener("online", readNow);
  document.addEventListener("visibilitychange", back);
  return () => {
    window.removeEventListener("focus", back);
    window.removeEventListener("online", readNow);
    document.removeEventListener("visibilitychange", back);
  };
}

/** `readAgainOnReturn` for a component; always calls the newest `read`. */
export function useReadAgainOnReturn(read: () => void, enabled = true): void {
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  }, [read]);
  useEffect(() => (enabled ? readAgainOnReturn(() => latest.current()) : undefined), [enabled]);
}
