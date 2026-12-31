// A no-account file's marks go into IndexedDB, which takes a few turns of the
// page. A page that is being closed or loaded again gets none, so a text box
// still being typed in, or a path half drawn, was lost (KAL-1054). So each
// change to the marks is also written to localStorage, which is done at once,
// and taken away when IndexedDB has it. What is still there when the file is
// read again goes in then (store.ts).

/** `pending-` so get-app.js counts it as work this browser holds. */
const PREFIX = "walkthru:pending-device-marks:";

export type LeavingMarks = { key: string; mutation: unknown };

/** This page's own changes, still on their way into IndexedDB. */
const onTheirWay = new Set<string>();
let count = 0;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Keeps a change until `drop`. `taken` says another tab has put it in the file since. */
export function keepLeavingMarks(walkthroughId: string, mutation: unknown) {
  const at = Date.now();
  count += 1;
  const key = `${PREFIX}${walkthroughId}#${at}-${count}-${Math.random().toString(36).slice(2, 8)}`;
  const store = storage();
  let kept = false;
  try {
    store?.setItem(key, JSON.stringify({ at, count, mutation }));
    kept = Boolean(store);
  } catch {
    // No room: IndexedDB still gets it if the page stays a moment.
  }
  if (kept) onTheirWay.add(key);
  return {
    taken: () => kept && store!.getItem(key) === null,
    drop: () => {
      onTheirWay.delete(key);
      if (kept) store!.removeItem(key);
    },
  };
}

/** Changes a page that is gone left behind, in the order they were made. */
export function leftBehindMarks(walkthroughId: string): LeavingMarks[] {
  const store = storage();
  if (!store) return [];
  const found: Array<LeavingMarks & { at: number; count: number }> = [];
  for (const key of Object.keys(store)) {
    if (!key.startsWith(`${PREFIX}${walkthroughId}#`) || onTheirWay.has(key)) continue;
    try {
      const { at, count: nth, mutation } = JSON.parse(store.getItem(key) ?? "");
      found.push({ key, at, count: nth, mutation });
    } catch {
      store.removeItem(key);
    }
  }
  return found.sort((a, b) => a.at - b.at || a.count - b.count).map(({ key, mutation }) => ({ key, mutation }));
}

/**
 * Takes them away as they go into the file. Answers how to put them back if
 * the file did not keep them.
 */
export function takeLeftBehindMarks(marks: LeavingMarks[]): () => void {
  const store = storage();
  const values = marks.map(({ key }) => [key, store?.getItem(key) ?? null] as const);
  for (const [key] of values) store?.removeItem(key);
  return () => {
    for (const [key, value] of values) {
      try {
        if (value !== null) store?.setItem(key, value);
      } catch {
        /* no room any more */
      }
    }
  };
}

export function dropLeftBehindMarks(walkthroughId: string) {
  takeLeftBehindMarks(leftBehindMarks(walkthroughId));
}
