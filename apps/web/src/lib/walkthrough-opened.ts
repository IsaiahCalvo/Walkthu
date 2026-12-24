import { useMemo, useSyncExternalStore } from "react";
import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";

type Opens = ReadonlyMap<string, string>;

const NO_OPENS: Opens = new Map();
// Kept per person: two people may open the same shared walkthrough in turn on
// one computer.
const opensByUser = new Map<string, Opens>();
const listeners = new Set<() => void>();

function setOpened(userId: string, walkthroughId: string, openedAt: string) {
  opensByUser.set(userId, new Map(opensByUser.get(userId)).set(walkthroughId, openedAt));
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
  return lazyBrowserSupabase()
    .then((supabase) => supabase.rpc("mark_walkthrough_opened", { p_walkthrough_id: walkthroughId }))
    .then(
      ({ data }) => {
        // A later open of the same walkthrough is still out: it will answer.
        if (typeof data !== "string" || opensByUser.get(userId)?.get(walkthroughId) !== openedAt) return;
        setOpened(userId, walkthroughId, data);
      },
      () => undefined,
    );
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
    () => opensByUser.get(userId) ?? NO_OPENS,
    () => NO_OPENS,
  );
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
