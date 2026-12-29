/**
 * Rows kept on this device until the server has them (the offline outboxes).
 *
 * Every row has its own localStorage key. The rows used to share one array,
 * so two tabs on one walk each read it, changed it and wrote all of it back:
 * a tab writing at the same moment as the other threw away the row the other
 * had just added (Walkthu #816). With a key each, adding or dropping one row
 * never touches another tab's.
 *
 * Rows an older version left in the shared array are still read, and move to
 * keys of their own the next time anything changes.
 */

/** Sent on window when a row is added, so the sync status counts it at once. */
export const LOCAL_ROWS_ADDED_EVENT = "walkthru:local-rows-added";

type Kept<T> = { order: number; row: T };

export type LocalRows<T> = {
  /** The rows of one walk, oldest first. */
  list: (scope: string) => T[];
  /**
   * Replaces the rows of one walk with what `next` makes of them. Only the
   * rows that differ are written. False when this device can't keep them.
   */
  change: (scope: string, next: (rows: T[]) => T[]) => boolean;
  /** The row's id when `key` is one of this walk's rows, for a storage event. */
  idFromKey: (scope: string, key: string | null) => string | null;
  /** What another tab just did to one of this walk's rows; null for any other storage event. */
  fromOtherTab: (scope: string, event: StorageEvent) => { id: string; before: T | null; now: T | null } | null;
};

export function announceLocalRowAdded() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(LOCAL_ROWS_ADDED_EVENT));
}

export function createLocalRows<T>({
  prefix,
  idOf,
  isRow,
}: {
  prefix: string;
  idOf: (row: T) => string;
  isRow: (value: unknown) => value is T;
}): LocalRows<T> {
  const sharedKey = (scope: string) => `${prefix}${scope}`;
  const rowPrefix = (scope: string) => `${prefix}${scope}#`;
  const rowKey = (scope: string, id: string) => `${rowPrefix(scope)}${id}`;

  function readShared(scope: string): T[] {
    try {
      const raw = window.localStorage.getItem(sharedKey(scope));
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isRow) : [];
    } catch {
      return [];
    }
  }

  function readOwn(scope: string): Kept<T>[] {
    const start = rowPrefix(scope);
    const kept: Kept<T>[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(start)) continue;
      try {
        const value = JSON.parse(window.localStorage.getItem(key) ?? "null") as Partial<Kept<unknown>> | null;
        if (value && typeof value.order === "number" && isRow(value.row)) {
          kept.push({ order: value.order, row: value.row });
        }
      } catch {
        /* not one of ours */
      }
    }
    return kept;
  }

  function read(scope: string): Kept<T>[] {
    if (typeof window === "undefined") return [];
    try {
      const own = readOwn(scope);
      const ids = new Set(own.map(({ row }) => idOf(row)));
      const shared = readShared(scope)
        .filter((row) => !ids.has(idOf(row)))
        .map((row, index) => ({ order: index, row }));
      return [...shared, ...own].sort((a, b) => a.order - b.order);
    } catch {
      return [];
    }
  }

  const parseKept = (text: string | null): T | null => {
    try {
      const { row } = (JSON.parse(text ?? "null") ?? {}) as Partial<Kept<unknown>>;
      return isRow(row) ? row : null;
    } catch {
      return null;
    }
  };

  return {
    list: (scope) => read(scope).map(({ row }) => row),
    idFromKey: (scope, key) => (key?.startsWith(rowPrefix(scope)) ? key.slice(rowPrefix(scope).length) : null),
    fromOtherTab(scope, event) {
      const id = this.idFromKey(scope, event.key);
      return id === null ? null : { id, before: parseKept(event.oldValue), now: parseKept(event.newValue) };
    },
    change(scope, next) {
      if (typeof window === "undefined") return false;
      try {
        const storage = window.localStorage;
        const before = read(scope);
        const known = new Map(before.map((kept) => [idOf(kept.row), { order: kept.order, text: JSON.stringify(kept.row) }]));
        const rows = next(before.map(({ row }) => row));
        const shared = storage.getItem(sharedKey(scope)) !== null;
        let last = before.reduce((max, { order }) => Math.max(max, order), 0);
        const left = new Set<string>();
        let added = false;
        for (const row of rows) {
          const id = idOf(row);
          left.add(id);
          const old = known.get(id);
          if (old && !shared && old.text === JSON.stringify(row)) continue;
          if (!old) {
            last = Math.max(Date.now(), last + 1);
            added = true;
          }
          storage.setItem(rowKey(scope, id), JSON.stringify({ order: old?.order ?? last, row }));
        }
        for (const id of known.keys()) if (!left.has(id)) storage.removeItem(rowKey(scope, id));
        if (shared) storage.removeItem(sharedKey(scope));
        if (added) announceLocalRowAdded();
        return true;
      } catch {
        return false;
      }
    },
  };
}
