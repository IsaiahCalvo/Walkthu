/**
 * Work on its way to the server, kept on this device while the page is put
 * away (KAL-1017).
 *
 * A send on a dead connection can hang for half a minute before the outboxes
 * take the work over. A phone may end a hidden app in that time, and then the
 * work was nowhere. So when the page goes out of sight, everything still on
 * its way is kept as offline work is, and taken off again when its answer
 * comes or the page is back in sight. If the page never comes back, the next
 * open sends it.
 */

export type InFlight<T> = {
  /** Notes work as it is sent. Call the answer once it is settled. */
  track: (key: string, item: T) => Settle;
  /** What is kept under this key is no longer only a stand-in: leave it. */
  ownRow: (key: string) => void;
  has: (key: string) => boolean;
  /** What is kept under this key only in case the page closes. */
  standIns: (key: string) => readonly T[];
};

/** `"kept"`: the outbox has it now. `"done"`: the server answered. */
export type Settle = (how: "kept" | "done") => void;

function pageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Calls `away` when the page goes out of sight or closes, `back` when it returns. */
export function watchPageAway(away: () => void, back: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onVisibility = () => (pageHidden() ? away() : back());
  window.addEventListener("pagehide", away);
  window.addEventListener("pageshow", back);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener("pagehide", away);
    window.removeEventListener("pageshow", back);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

export function createInFlight<T>({
  keep,
  drop,
}: {
  /** Keeps the work under one key, oldest first. */
  keep: (items: T[]) => unknown;
  /** Takes it off this device again. */
  drop: (items: T[]) => unknown;
}): InFlight<T> {
  const sending = new Map<string, T[]>();
  const kept = new Map<string, T[]>();
  // A file takes a moment to write: its keep and drop go one after the other.
  const writing = new Map<string, Promise<unknown>>();
  let watching = false;

  const write = (key: string, run: () => unknown) => {
    const before = writing.get(key);
    const result = before ? before.then(run) : run();
    if (!(result instanceof Promise)) return;
    const settled = result.catch(() => undefined).finally(() => {
      if (writing.get(key) === settled) writing.delete(key);
    });
    writing.set(key, settled);
  };

  const keepOne = (key: string) => {
    const items = sending.get(key);
    dropOne(key);
    if (!items?.length) return;
    const now = [...items];
    kept.set(key, now);
    write(key, () => keep(now));
  };

  const dropOne = (key: string) => {
    const items = kept.get(key);
    if (!items) return;
    kept.delete(key);
    write(key, () => drop(items));
  };

  return {
    track(key, item) {
      if (!watching) {
        watching = true;
        watchPageAway(
          () => {
            for (const known of sending.keys()) if (!kept.has(known)) keepOne(known);
          },
          () => {
            for (const known of [...kept.keys()]) dropOne(known);
          },
        );
      }
      sending.set(key, [...(sending.get(key) ?? []), item]);
      if (pageHidden()) keepOne(key);
      let open = true;
      return (how) => {
        if (!open) return;
        open = false;
        const rest = (sending.get(key) ?? []).filter((other) => other !== item);
        if (rest.length > 0) sending.set(key, rest);
        else sending.delete(key);
        if (how === "kept") kept.delete(key);
        else if (kept.has(key)) keepOne(key);
      };
    },
    ownRow: (key) => void kept.delete(key),
    has: (key) => sending.has(key),
    standIns: (key) => kept.get(key) ?? [],
  };
}
