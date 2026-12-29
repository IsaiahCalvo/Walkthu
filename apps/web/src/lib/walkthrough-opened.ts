import { useEffect, useMemo, useSyncExternalStore } from "react";
import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";

type Opens = ReadonlyMap<string, string>;

const NO_OPENS: Opens = new Map();
// Kept per person: two people may open the same shared walkthrough in turn on
// one computer.
const opensByUser = new Map<string, Opens>();
const listeners = new Set<() => void>();

// Opens the server hasn't heard of: made with no connection, or of a walk that
// itself still waits to be sent. They used to be lost, so Home said "Not
// opened yet" of a walk made and opened offline (KAL-1017).
const waitingKey = (userId: string) => `walkthru:opens-waiting:${userId}`;
const WAIT_MS = 14 * 24 * 60 * 60 * 1000;

function readWaiting(userId: string): [string, string][] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(waitingKey(userId)) ?? "{}");
    if (!kept || typeof kept !== "object") return [];
    return Object.entries(kept)
      .filter((entry): entry is [string, string] => Date.now() - Date.parse(String(entry[1])) < WAIT_MS)
      .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  } catch {
    return [];
  }
}

function setWaiting(userId: string, walkthroughId: string, openedAt: string | null) {
  try {
    const rest = readWaiting(userId).filter(([id]) => id !== walkthroughId);
    if (openedAt) rest.push([walkthroughId, openedAt]);
    if (rest.length) window.localStorage.setItem(waitingKey(userId), JSON.stringify(Object.fromEntries(rest)));
    else window.localStorage.removeItem(waitingKey(userId));
  } catch {
    // No room or no storage: the open shows until the page is closed.
  }
}

function opensOf(userId: string): Opens {
  let opens = opensByUser.get(userId);
  if (!opens) {
    opens = typeof window === "undefined" ? NO_OPENS : new Map(readWaiting(userId));
    opensByUser.set(userId, opens);
  }
  return opens;
}

function setOpened(userId: string, walkthroughId: string, openedAt: string) {
  opensByUser.set(userId, new Map(opensOf(userId)).set(walkthroughId, openedAt));
  for (const listener of listeners) listener();
}

/**
 * Home's Last opened (KAL-907 round 4, Survey's document_opens): written
 * once each time a walkthrough opens, through the one database call that
 * stamps the server's clock. It is per person. Home shows this device's time
 * at once, until the server's own time replaces it (KAL-998, Survey's
 * recordDocumentOpened). A database without the round 4 migration says no,
 * and nothing else changes.
 */
export function markWalkthroughOpened(userId: string, walkthroughId: string): Promise<void> {
  const openedAt = new Date().toISOString();
  setOpened(userId, walkthroughId, openedAt);
  setWaiting(userId, walkthroughId, openedAt);
  return tellServer(userId, walkthroughId, openedAt);
}

function tellServer(userId: string, walkthroughId: string, openedAt: string): Promise<void> {
  return lazyBrowserSupabase()
    .then((supabase) => supabase.rpc("mark_walkthrough_opened", { p_walkthrough_id: walkthroughId }))
    .then(
      ({ data }) => {
        // A later open of the same walkthrough is still out: it will answer.
        if (typeof data !== "string" || opensOf(userId).get(walkthroughId) !== openedAt) return;
        setWaiting(userId, walkthroughId, null);
        setOpened(userId, walkthroughId, data);
      },
      () => undefined,
    );
}

const telling = new Set<string>();
/** Tells the server of the opens it missed, oldest first, so their order holds. */
async function tellWaitingOpens(userId: string) {
  if (telling.has(userId) || !serverReached()) return;
  telling.add(userId);
  try {
    for (const [id, openedAt] of readWaiting(userId)) {
      if (!serverReached()) return;
      if (opensOf(userId).get(id) === openedAt) await tellServer(userId, id, openedAt);
    }
  } finally {
    telling.delete(userId);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

type OpenedRow = { id: string; opened_at?: string };

/** Home's rows with the opens made since the list was read from the server. */
export function useWithRecentOpens<T extends OpenedRow>(rows: T[], userId: string): T[];
export function useWithRecentOpens<T extends OpenedRow>(rows: T[] | null, userId: string): T[] | null;
export function useWithRecentOpens<T extends OpenedRow>(rows: T[] | null, userId: string): T[] | null {
  const opens = useSyncExternalStore(
    subscribe,
    () => opensOf(userId),
    () => NO_OPENS,
  );
  useEffect(() => {
    const tell = () => void tellWaitingOpens(userId);
    tell();
    return subscribeServerReached(tell);
  }, [userId]);
  return useMemo(
    () =>
      !rows || opens.size === 0
        ? rows
        : rows.map((row) => {
            const openedAt = opens.get(row.id);
            if (!openedAt || (row.opened_at && Date.parse(row.opened_at) >= Date.parse(openedAt))) return row;
            return { ...row, opened_at: openedAt };
          }),
    [opens, rows],
  );
}
