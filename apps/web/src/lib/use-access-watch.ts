"use client";

import { useEffect, useRef, useState } from "react";

/** "unknown" (offline, a slow server) changes nothing on screen. */
export type AccessAnswer = "open" | "ended" | "unknown";

export const ACCESS_CHECK_MS = 30_000;

const ASK_NOW = "walkthru:ask-access";

/** Something was just refused: have every open watch look again now. */
export function askAccessNow() {
  window.dispatchEvent(new Event(ASK_NOW));
}

/**
 * Asks, while this tab is in view, whether the person may still open what they
 * have open, so taking a share away also ends the walk already on their screen
 * (#1017). One refusal is asked again at once before it counts.
 */
export function useAccessWatch(
  check: (() => Promise<AccessAnswer>) | null,
  everyMs = ACCESS_CHECK_MS,
): boolean {
  const [ended, setEnded] = useState(false);
  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  }, [check]);
  const watching = check !== null;

  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    let running = false;
    const ask = async (): Promise<AccessAnswer> => {
      try {
        return (await checkRef.current?.()) ?? "unknown";
      } catch {
        return "unknown";
      }
    };
    const run = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      let answer = await ask();
      if (answer === "ended") answer = await ask();
      running = false;
      if (!stopped && answer !== "unknown") setEnded(answer === "ended");
    };
    const onVisible = () => void run();
    onVisible();
    const timer = window.setInterval(onVisible, everyMs);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(ASK_NOW, onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(ASK_NOW, onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [everyMs, watching]);

  // Kept while the watch rests, so a tab switched back to stays ended.
  return ended;
}
