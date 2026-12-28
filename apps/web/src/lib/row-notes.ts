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

export type RowNote = { table: string; op: "INSERT" | "UPDATE" | "DELETE"; rows: Array<{ id?: string; version?: number }> };
type Client = Pick<SupabaseClient, "channel" | "removeChannel">;

// client -> topic -> the channel on its way out. supabase.channel(topic) hands
// back a channel that is still closing, so a new listener waits for it.
const leaving = new WeakMap<Client, Map<string, Promise<unknown>>>();

const isRefused = (error: unknown) =>
  /unauthori|permission|forbidden|denied|not allowed/i.test(String((error as Error | undefined)?.message ?? error ?? ""));

type Listener = {
  table: string;
  onNote: (note: RowNote) => void;
  onRejoined?: () => void;
  onJoined?: () => void;
  missedSome: boolean;
};
type SharedTopic = { listeners: Set<Listener>; add: (listener: Listener) => void; remove: (listener: Listener) => void };

// client -> topic -> its one channel, shared by everyone on this page who
// listens to it (an open walk's comments and its Nodes).
const shared = new WeakMap<Client, Map<string, SharedTopic>>();

/**
 * Hears every note about `table` on one topic. `onRejoined` runs when the
 * channel comes back after a break, because notes sent meanwhile are gone.
 * `onJoined` runs each time the channel is up, the first time too. Returns a
 * stop function.
 */
export function listenToRowNotes(
  client: Client,
  { scope, id, table, onNote, onRejoined, onJoined }: {
    scope: "walkthrough";
    id: string;
    table: string;
    onNote: (note: RowNote) => void;
    onRejoined?: () => void;
    onJoined?: () => void;
  },
): () => void {
  const topic = `rows:${scope}:${id}`;
  const topics = shared.get(client) ?? new Map<string, SharedTopic>();
  shared.set(client, topics);
  let entry = topics.get(topic);
  if (!entry) {
    const mine: SharedTopic = openTopic(client, topic, () => { if (topics.get(topic) === mine) topics.delete(topic); });
    entry = mine;
    topics.set(topic, mine);
  }
  const listener: Listener = { table, onNote, onRejoined, onJoined, missedSome: false };
  entry.add(listener);
  return () => entry.remove(listener);
}

function openTopic(client: Client, topic: string, onEmpty: () => void): SharedTopic {
  const listeners = new Set<Listener>();
  let channel: RealtimeChannel | null = null;
  let joined = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let refusals = 0;
  let stopped = false;

  const leave = () => {
    const old = channel;
    channel = null;
    joined = false;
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
        if (channel !== mine || !note || !Array.isArray(note.rows)) return;
        for (const listener of [...listeners]) if (listener.table === note.table) listener.onNote(note as RowNote);
      })
      .subscribe((status, error) => {
        if (channel !== mine) return;
        if (status === "SUBSCRIBED") {
          refusals = 0;
          joined = true;
          for (const listener of [...listeners]) {
            if (listener.missedSome) listener.onRejoined?.();
            listener.missedSome = false;
            listener.onJoined?.();
          }
          return;
        }
        joined = false;
        for (const listener of listeners) listener.missedSome = true;
        if (status !== "CHANNEL_ERROR" || !isRefused(error)) return;
        // Realtime would ask again within seconds, each time at the database's cost.
        leave();
        retryTimer = setTimeout(join, Math.min(REFUSED_RETRY_MAX_MS, REFUSED_RETRY_MS * 4 ** refusals));
        refusals += 1;
      });
  };

  return {
    listeners,
    add(listener) {
      listeners.add(listener);
      if (joined) {
        queueMicrotask(() => { if (joined && listeners.has(listener)) listener.onJoined?.(); });
        return;
      }
      // A new listener may come with a new sign-in: ask now, not at the next retry.
      if (!channel) {
        clearTimeout(retryTimer);
        refusals = 0;
        join();
      }
    },
    remove(listener) {
      if (!listeners.delete(listener) || listeners.size > 0) return;
      stopped = true;
      clearTimeout(retryTimer);
      leave();
      onEmpty();
    },
  };
}
