// "This row changed", told by the database (KAL-985).
//
// Listening through Realtime `postgres_changes` makes Realtime ask the shared
// database for changes twice a second while even one person listens. Instead
// the table posts a short note on a PRIVATE Broadcast topic, `rows:<scope>:<id>`
// (Survey repo: supabase/migrations/*_kal_985_row_notes.sql). A note is
// { table, op, rows } and its rows carry keys, not content: the screen reads the
// changed row itself, so the table's own rules still decide who sees it.
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

const ROW_NOTES_EVENT = "rows";
// A refused join is asked again, ever more slowly: access may come back, or
// the sign-in may only just have landed.
const REFUSED_RETRY_MS = 2_000;
const REFUSED_RETRY_MAX_MS = 10 * 60_000;

export type RowNote = { table: string; op: "INSERT" | "UPDATE" | "DELETE"; rows: Array<{ id?: string }> };
type Client = Pick<SupabaseClient, "channel" | "removeChannel">;

// client -> topic -> the channel on its way out. supabase.channel(topic) hands
// back a channel that is still closing, so a new listener waits for it.
const leaving = new WeakMap<Client, Map<string, Promise<unknown>>>();

const isRefused = (error: unknown) =>
  /unauthori|permission|forbidden|denied|not allowed/i.test(String((error as Error | undefined)?.message ?? error ?? ""));

/**
 * Hears every note about `table` on one topic. `onRejoined` runs when the
 * channel comes back after a break, because notes sent meanwhile are gone.
 * One listener per topic. Returns a stop function.
 */
export function listenToRowNotes(
  client: Client,
  { scope, id, table, onNote, onRejoined }: {
    scope: "walkthrough";
    id: string;
    table: string;
    onNote: (note: RowNote) => void;
    onRejoined?: () => void;
  },
): () => void {
  const topic = `rows:${scope}:${id}`;
  let channel: RealtimeChannel | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let refusals = 0;
  let missedSome = false;
  let stopped = false;

  const leave = () => {
    const old = channel;
    channel = null;
    if (!old) return;
    const byTopic = leaving.get(client) ?? new Map<string, Promise<unknown>>();
    leaving.set(client, byTopic);
    const gone: Promise<unknown> = Promise.resolve()
      .then(() => client.removeChannel(old))
      .catch(() => undefined)
      .then(() => { if (byTopic.get(topic) === gone) byTopic.delete(topic); });
    byTopic.set(topic, gone);
  };

  const join = () => {
    if (stopped || channel) return;
    const closing = leaving.get(client)?.get(topic);
    if (closing) {
      void closing.then(join);
      return;
    }
    const mine = client.channel(topic, { config: { private: true, broadcast: { self: false, ack: false } } });
    channel = mine;
    mine
      .on("broadcast", { event: ROW_NOTES_EVENT }, (message: { payload?: Partial<RowNote> }) => {
        const note = message.payload;
        if (channel === mine && note?.table === table && Array.isArray(note.rows)) onNote(note as RowNote);
      })
      .subscribe((status, error) => {
        if (channel !== mine) return;
        if (status === "SUBSCRIBED") {
          refusals = 0;
          if (missedSome) onRejoined?.();
          missedSome = false;
          return;
        }
        missedSome = true;
        if (status !== "CHANNEL_ERROR" || !isRefused(error)) return;
        // Realtime would ask again within seconds, each time at the database's cost.
        leave();
        retryTimer = setTimeout(join, Math.min(REFUSED_RETRY_MAX_MS, REFUSED_RETRY_MS * 4 ** refusals));
        refusals += 1;
      });
  };

  join();
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    leave();
  };
}
