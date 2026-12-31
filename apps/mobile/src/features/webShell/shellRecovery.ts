// How the web screens come back by themselves, as Survey's phone app does
// (mobile-expo/App.tsx): after a lost connection, a load that stalls, or the
// phone ending the web view's process to free memory.

/** A load that shows no progress for this long has stalled. */
export const LOAD_STALL_MS = 15_000;

/** A web view that has not even begun to load after this long has stalled. */
export const START_STALL_MS = 30_000;

const RETRY_WAITS_MS = [4_000, 8_000, 15_000, 30_000];

/** How long to wait before the next try, given how many have failed already. */
export function retryWaitMs(failedTries: number): number {
  return RETRY_WAITS_MS[Math.min(Math.max(failedTries, 0), RETRY_WAITS_MS.length - 1)]!;
}

const CRASH_WINDOW_MS = 60_000;
const CRASHES_BEFORE_STOP = 3;

/**
 * Counts the times the web view's process ended. True: reload the page. False
 * on the third in a minute, so a page that always crashes can't loop.
 */
export function createCrashGuard(now: () => number = Date.now) {
  let crashes: number[] = [];
  return {
    mayReload(): boolean {
      const at = now();
      crashes = [...crashes.filter((time) => at - time < CRASH_WINDOW_MS), at];
      return crashes.length < CRASHES_BEFORE_STOP;
    },
    reset() {
      crashes = [];
    },
  };
}
