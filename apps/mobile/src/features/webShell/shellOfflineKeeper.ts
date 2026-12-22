// When the web screens' walks are saved on the phone (KAL-966): the walk list
// once the page is up, and a walk soon after it opens, then again when the
// person leaves it or the app, so what they changed on the page is there too.
// Spaced out, because each save reads the shared database.
const ID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The page itself loads first. */
export const KEEP_AFTER_MS = 5_000;
export const LIST_EVERY_MS = 10 * 60_000;
/** Opening a walk again this soon finds what was just saved. */
export const WALK_EVERY_MS = 10 * 60_000;
/** Leaving a walk saves again only when this much time could have changed it. */
export const LEAVE_AFTER_MS = 60_000;

/** The walk a page of the web screens shows, or null. */
export function walkOnPage(path: string): string | null {
  const id = /^\/walkthroughs\/([^/?#]+)/.exec(path)?.[1];
  return id && ID_PATTERN.test(id) ? id.toLowerCase() : null;
}

type Deps = {
  saveList: () => Promise<unknown>;
  /** Resolves false when some of the walk could not be saved. */
  saveWalk: (walkthroughId: string) => Promise<boolean>;
  /** False while native must not use its session (the page is about to renew it). */
  mayRun: () => boolean;
  now?: () => number;
};

export function createOfflineKeeper({ saveList, saveWalk, mayRun, now = Date.now }: Deps) {
  let ready = false;
  let open: string | null = null;
  let listAt = -Infinity;
  const savedAt = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  // One save at a time; a walk asked for twice waits once.
  let running: Promise<void> = Promise.resolve();
  const waiting = new Set<string>();

  function queueWalk(id: string, every: number) {
    if (waiting.has(id) || now() - (savedAt.get(id) ?? -Infinity) < every) return;
    waiting.add(id);
    running = running.then(async () => {
      waiting.delete(id);
      if (!mayRun()) return;
      const startedAt = now();
      // A save that failed is tried again the next time the walk comes up.
      if (await saveWalk(id).catch(() => false)) savedAt.set(id, startedAt);
    });
  }

  function queueList() {
    if (now() - listAt < LIST_EVERY_MS) return;
    const before = listAt;
    listAt = now();
    running = running.then(async () => {
      const saved = mayRun() && (await saveList().then(() => true, () => false));
      if (!saved) listAt = before;
    });
  }

  function soon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      queueList();
      if (open) queueWalk(open, WALK_EVERY_MS);
    }, KEEP_AFTER_MS);
  }

  function leave(id: string) {
    // Only a walk that stayed open long enough to be saved is saved again.
    if (savedAt.has(id)) queueWalk(id, LEAVE_AFTER_MS);
  }

  return {
    /** The page is up and has the session. */
    pageReady() {
      ready = true;
      soon();
    },
    pathChanged(path: string) {
      const next = walkOnPage(path);
      if (next === open) return;
      const last = open;
      open = next;
      if (!ready) return;
      if (last) leave(last);
      soon();
    },
    appStateChanged(state: string) {
      if (!ready) return;
      if (state === "active") soon();
      else if (state === "background" && open) leave(open);
    },
    dispose() {
      ready = false;
      if (timer) clearTimeout(timer);
      timer = null;
    },
    /** For tests: everything asked for so far is done. */
    settled: () => running,
  };
}
