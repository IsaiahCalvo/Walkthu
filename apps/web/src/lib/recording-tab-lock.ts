const lockName = (walkthroughId: string) => `walkthru-recording:${walkthroughId}`;

/**
 * One recording per walk per device (#597). Two tabs share a device, so the
 * server can't tell them apart: the tab that records holds a browser lock
 * named for the walk, and another tab's Start finds it taken.
 *
 * Resolves a release function when this tab now holds the lock, or null
 * when another tab does. A browser without locks always gets a release
 * that does nothing, as before.
 */
export async function claimRecordingTab(walkthroughId: string): Promise<(() => void) | null> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks || typeof locks.request !== "function") return () => {};
  return new Promise((resolve) => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    locks
      .request(lockName(walkthroughId), { ifAvailable: true }, async (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        resolve(release);
        await held;
      })
      .catch(() => resolve(() => {}));
  });
}

/**
 * Whether a tab of this browser is recording the walk now, this one included.
 * Null when the browser can't tell.
 */
export async function recordingTabBusy(walkthroughId: string): Promise<boolean | null> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks || typeof locks.query !== "function") return null;
  try {
    const { held = [] } = await locks.query();
    return held.some((lock) => lock.name === lockName(walkthroughId));
  } catch {
    return null;
  }
}
