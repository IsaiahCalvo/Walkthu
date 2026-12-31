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
// Some company networks let the app through but not live notes. Then what is
// new is read the ordinary way, now and again, while someone looks at the page.
export const WITHOUT_NOTES_FIRST_MS = 8_000;
export const WITHOUT_NOTES_MS = 20_000;

export type RowNote = { table: string; op: "INSERT" | "UPDATE" | "DELETE"; rows: Array<{ id?: string; version?: number }> };
type Client = Pick<SupabaseClient, "channel" | "removeChannel"> & Partial<Pick<SupabaseClient, "auth" | "realtime">>;

// client -> topic -> the channel on its way out. supabase.channel(topic) hands
// back a channel that is still closing, so a new listener waits for it.
const leaving = new WeakMap<Client, Map<string, Promise<unknown>>>();

const isRefused = (error: unknown) =>
  /unauthori|permission|forbidden|denied|not allowed/i.test(String((error as Error | undefined)?.message ?? error ?? ""));

const beingLookedAt = () =>
  typeof document === "undefined" || (document.visibilityState !== "hidden" && navigator.onLine !== false);

type Listener = {
  table: string;
  onNote: (note: RowNote) => void;
  onRejoined?: () => void;
  onJoined?: () => void;
  missedSome: boolean;
};
type SharedTopic = {
  listeners: Set<Listener>;
  add: (listener: Listener) => void;
  remove: (listener: Listener) => void;
  /** A new sign-in: a refused ask starts over. */
  signedInAnew: () => void;
};

// client -> topic -> its one channel, shared by everyone on this page who
// listens to it (an open walk's comments and its Nodes).
const shared = new WeakMap<Client, { topics: Map<string, SharedTopic>; stopHearing: () => void }>();

// Signed out elsewhere (a changed password), every ask is refused and the next
// one waits up to ten minutes. A new sign-in ends that wait, as in Survey.
function askAgainOnSignIn(client: Client, topics: Map<string, SharedTopic>) {
  let token: string | null = null;
  const heard = client.auth?.onAuthStateChange?.((event, session) => {
    if (event === "SIGNED_OUT") { token = null; return; }
    const next = session?.access_token;
    if (!next || next === token) return; // a tab that comes back says SIGNED_IN too
    token = next;
    // Not inside the call: Realtime reads the same sign-in, which is held here.
    setTimeout(async () => {
      try { await client.realtime?.setAuth?.(); } catch { /* the join says so */ }
      for (const topic of [...topics.values()]) topic.signedInAnew();
    }, 0);
  });
  return () => heard?.data?.subscription?.unsubscribe();
}

/**
 * Hears every note about `table` on one topic. `onRejoined` runs when the
 * channel comes back after a break, because notes sent meanwhile are gone.
 * `onJoined` runs each time the channel is up, the first time too. While the
 * channel can't be had, one of the two runs now and again. Returns a stop
 * function.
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
  let known = shared.get(client);
  if (!known) {
    const topics = new Map<string, SharedTopic>();
    known = { topics, stopHearing: askAgainOnSignIn(client, topics) };
    shared.set(client, known);
  }
  const { topics: byTopic, stopHearing } = known;
  let entry = byTopic.get(topic);
  if (!entry) {
    const mine: SharedTopic = openTopic(client, topic, () => {
      if (byTopic.get(topic) === mine) byTopic.delete(topic);
      if (byTopic.size > 0) return;
      stopHearing();
      shared.delete(client);
    });
    entry = mine;
    byTopic.set(topic, mine);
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
  let lookTimer: ReturnType<typeof setTimeout> | undefined;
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

  const lookWithoutNotes = (wait: number) => {
    clearTimeout(lookTimer);
    lookTimer = setTimeout(() => {
      if (stopped || joined) return;
      // No channel at all is a refused one: a read would be refused too.
      if (channel && beingLookedAt()) {
        for (const listener of [...listeners]) (listener.onJoined ?? listener.onRejoined)?.();
      }
      lookWithoutNotes(WITHOUT_NOTES_MS);
    }, wait);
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
          clearTimeout(lookTimer);
          for (const listener of [...listeners]) {
            if (listener.missedSome) listener.onRejoined?.();
            listener.missedSome = false;
            listener.onJoined?.();
          }
          return;
        }
        if (joined) lookWithoutNotes(WITHOUT_NOTES_FIRST_MS);
        joined = false;
        for (const listener of listeners) listener.missedSome = true;
        // CLOSED here is the server's own: it shuts a topic when the sign-in
        // behind it ends, and Realtime never opens that channel again.
        if (status !== "CLOSED" && (status !== "CHANNEL_ERROR" || !isRefused(error))) return;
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
      lookWithoutNotes(WITHOUT_NOTES_FIRST_MS);
      // A new listener may come with a new sign-in: ask now, not at the next retry.
      if (!channel) {
        clearTimeout(retryTimer);
        refusals = 0;
        join();
      }
    },
    signedInAnew() {
      // An ask still on its way went out as the old sign-in: refused, it waits the short time.
      refusals = 0;
      if (channel) return;
      clearTimeout(retryTimer);
      join();
    },
    remove(listener) {
      if (!listeners.delete(listener) || listeners.size > 0) return;
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(lookTimer);
      leave();
      onEmpty();
    },
  };
}
