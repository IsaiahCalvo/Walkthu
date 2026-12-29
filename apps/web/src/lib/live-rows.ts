import type { SupabaseClient } from "@supabase/supabase-js";
import { listenToRowNotes, type RowNote } from "@/lib/row-notes";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { createClient } from "@/utils/supabase/client";

const GATHER_MS = 80;
const RETRY_MS = 1_500;
const RETRIES = 3;
const READ_CHUNK = 100;
const HIDDEN_PAUSE_MS = 15_000;
const OWN_SAVE_MS = 250;

// A build with no database set still opens a walk; it only isn't live.
export function liveClientOrNull(): SupabaseClient | null {
  try {
    const client = createClient() as unknown as SupabaseClient;
    return typeof client?.channel === "function" ? client : null;
  } catch {
    return null;
  }
}

/**
 * Hears which rows of an open walk changed and reads only those (#827).
 * Whatever changed before it could hear (the walk came from this device's
 * copy, the connection dropped, the tab was hidden) is read once it can.
 *
 * The rows are marked deleted, never removed, so a DELETE is the walk going.
 */
export function followWalkRows<Row extends { id: string; updated_at: string }>({
  client,
  walkthroughId,
  table,
  columns,
  since,
  alreadyHere,
  quietSince,
  take,
  again,
}: {
  client: SupabaseClient;
  walkthroughId: string;
  table: string;
  columns: string;
  /** The time of the newest row this screen holds, or null to read every row there is. */
  since: () => string | null;
  /** True for a note about a change this screen already shows, such as its own. */
  alreadyHere?: (row: RowNote["rows"][number]) => boolean;
  /**
   * For rows this screen saves too: null while a save of its own is on its way,
   * else a number that is another one after each save. What was read across a
   * save is read again, so an old answer never lands on a newer edit.
   */
  quietSince?: () => number | null;
  /** Puts the rows on screen. Answers with the ids it can't take yet. */
  take: (rows: Row[]) => Iterable<string> | void;
  /** Given the way to have rows read again, note or no note. */
  again?: (read: (ids: readonly string[]) => void) => void;
}): () => void {
  let stopped = false;
  let stopNotes: (() => void) | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let readTimer: ReturnType<typeof setTimeout> | undefined;
  let newest: string | null = null;
  let catchUp = false;
  let failures = 0;
  let waits = 0;
  const changed = new Map<string, RowNote["rows"][number]>();
  // Read for another reason than a note just heard, maybe before this screen
  // can hear again: a row changed a moment before one of these may be missed
  // still, so the next catch-up must not start from it.
  const unheard = new Set<string>();
  const ask = (id: string) => {
    changed.set(id, { id });
    unheard.add(id);
  };

  const from = () => {
    const here = since();
    return newest && (!here || Date.parse(newest) > Date.parse(here)) ? newest : here;
  };

  const readSoon = (wait = GATHER_MS) => {
    readTimer ??= setTimeout(() => {
      readTimer = undefined;
      void read();
    }, wait);
  };

  const hand = (rows: Row[], skip?: ReadonlySet<string>) => {
    for (const row of rows) if (!skip?.has(row.id) && (!newest || Date.parse(row.updated_at) > Date.parse(newest))) newest = row.updated_at;
    const waiting = new Set(rows.length ? take(rows) ?? [] : []);
    // They may clear up on their own: look again, but not for ever.
    waits = waiting.size ? waits + 1 : 0;
    if (waiting.size && waits <= RETRIES) {
      for (const id of waiting) ask(id);
      readSoon(RETRY_MS);
    }
  };

  const read = async () => {
    const quiet = quietSince?.();
    if (quiet === null) {
      if (!stopped) readSoon(OWN_SAVE_MS);
      return;
    }
    for (const [id, row] of changed) if (alreadyHere?.(row)) changed.delete(id);
    const batch = [...changed].slice(0, READ_CHUNK);
    const all = catchUp;
    if (stopped || (!all && batch.length === 0)) return;
    catchUp = false;
    const asked = new Set(batch.map(([id]) => id).filter((id) => unheard.delete(id)));
    const putBack = () => {
      for (const [id, row] of batch) {
        if (!changed.has(id)) changed.set(id, row);
        if (asked.has(id)) unheard.add(id);
      }
      catchUp ||= all;
    };
    for (const [id] of batch) changed.delete(id);
    try {
      const start = from();
      const rowsOfWalk = () => client.from(table).select(columns).eq("walkthrough_id", walkthroughId);
      const missed = () => (start ? rowsOfWalk().gt("updated_at", start) : rowsOfWalk().is("deleted_at", null));
      const answers = await Promise.all([
        ...(batch.length ? [rowsOfWalk().in("id", batch.map(([id]) => id))] : []),
        ...(all ? [readCuePages((first, last) => missed().order("updated_at").order("id").range(first, last))] : []),
      ]);
      if (stopped) return;
      if (quietSince?.() !== quiet) {
        putBack();
        readSoon(OWN_SAVE_MS);
        return;
      }
      answers.forEach(({ data, error }, index) => {
        if (error) throw error;
        hand((data ?? []) as unknown as Row[], batch.length && index === 0 ? asked : undefined);
      });
      failures = 0;
      if (changed.size && waits === 0) readSoon();
    } catch {
      if (stopped) return;
      // A lost connection reads everything it missed when it is back.
      putBack();
      // Whatever it heard of is read after the break in the connection now.
      for (const [id] of batch) unheard.add(id);
      failures += 1;
      if (failures <= RETRIES) readSoon(RETRY_MS * failures);
    }
  };

  again?.((ids) => {
    if (stopped) return;
    for (const id of ids) ask(id);
    failures = 0;
    readSoon();
  });

  const attach = () => {
    stopNotes ??= listenToRowNotes(client, {
      scope: "walkthrough",
      id: walkthroughId,
      table,
      onNote: ({ op, rows }) => {
        if (op === "DELETE") return;
        for (const row of rows) if (row.id) changed.set(row.id, row);
        failures = 0;
        readSoon();
      },
      onJoined: () => {
        catchUp = true;
        failures = 0;
        readSoon();
      },
    });
  };
  const detach = () => {
    stopNotes?.();
    stopNotes = null;
  };
  const onVisibility = () => {
    clearTimeout(hideTimer);
    if (document.visibilityState === "hidden") hideTimer = setTimeout(detach, HIDDEN_PAUSE_MS);
    else attach();
  };

  if (document.visibilityState !== "hidden") attach();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stopped = true;
    clearTimeout(hideTimer);
    clearTimeout(readTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    detach();
  };
}
