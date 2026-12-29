"use client";

import { useCallback, useState } from "react";

/**
 * True while the work given to `run` goes on.
 *
 * Not `useTransition`: its "pending" ends in a low-priority render, and
 * anything that updates often (a clock, a sound meter) keeps throwing that
 * render away. On a slow computer Pause and Stop stayed greyed out for as
 * long as the walk recorded (KAL-1054).
 */
export function useBusyWork(): readonly [boolean, (work: () => Promise<void>) => void] {
  const [running, setRunning] = useState(0);
  const run = useCallback((work: () => Promise<void>) => {
    setRunning((count) => count + 1);
    void work().finally(() => setRunning((count) => count - 1));
  }, []);
  return [running > 0, run];
}
