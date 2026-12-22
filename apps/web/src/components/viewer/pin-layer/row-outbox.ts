import { announceWaitingChange } from "@/lib/waiting-changes";

/**
 * Rows waiting on this device, one localStorage key each.
 *
 * They used to share one key as a list. Two tabs that each read the list and
 * wrote it back dropped the other's rows (#816). With a key each, a tab only
 * ever writes the row it is changing. A list left by an earlier version is
 * split up the first time it is read.
 */
export function createRowOutbox<Row>({
  prefix,
  idOf,
  isRow,
}: {
  prefix: string;
  idOf: (row: Row) => string;
  isRow: (value: unknown) => value is Row;
}) {
  const listKey = (walkthroughId: string) => `${prefix}${walkthroughId}`;
  const rowKey = (walkthroughId: string, id: string) => `${listKey(walkthroughId)}:${id}`;

  function parse(raw: string | null): unknown {
    try {
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function splitList(walkthroughId: string) {
    const raw = window.localStorage.getItem(listKey(walkthroughId));
    if (raw === null) return;
    const rows = parse(raw);
    for (const row of Array.isArray(rows) ? rows.filter(isRow) : []) {
      const key = rowKey(walkthroughId, idOf(row));
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify(row));
    }
    window.localStorage.removeItem(listKey(walkthroughId));
  }

  /** Reads as if the list were split, for when storage is too full to split it. */
  function unsplitRows(walkthroughId: string): Row[] {
    const rows = parse(window.localStorage.getItem(listKey(walkthroughId)));
    return Array.isArray(rows) ? rows.filter(isRow) : [];
  }

  function list(walkthroughId: string): Row[] {
    if (typeof window === "undefined") return [];
    const rows = new Map<string, Row>();
    try {
      try {
        splitList(walkthroughId);
      } catch {
        for (const row of unsplitRows(walkthroughId)) rows.set(idOf(row), row);
      }
      const start = `${listKey(walkthroughId)}:`;
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key?.startsWith(start)) continue;
        const row = parse(window.localStorage.getItem(key));
        if (isRow(row)) rows.set(idOf(row), row);
      }
    } catch {
      return [];
    }
    return [...rows.values()];
  }

  /** False when this device can't keep it. */
  function put(walkthroughId: string, row: Row): boolean {
    if (typeof window === "undefined") return false;
    try {
      window.localStorage.setItem(rowKey(walkthroughId, idOf(row)), JSON.stringify(row));
    } catch {
      return false;
    }
    announceWaitingChange();
    return true;
  }

  function remove(walkthroughId: string, id: string) {
    if (typeof window === "undefined") return;
    try {
      splitList(walkthroughId);
      window.localStorage.removeItem(rowKey(walkthroughId, id));
    } catch {
      // Storage is blocked: there was nothing kept to remove.
    }
    announceWaitingChange();
  }

  /** The row's id when `key` is one of this walkthrough's rows. */
  function idFromKey(walkthroughId: string, key: string | null): string | null {
    const start = `${listKey(walkthroughId)}:`;
    return key?.startsWith(start) ? key.slice(start.length) : null;
  }

  return { list, put, remove, idFromKey, get: (walk: string, id: string) => list(walk).find((row) => idOf(row) === id) };
}
