import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listenToRowNotes } from "./row-notes";

type Fake = {
  topic: string; options: unknown; closed: boolean;
  hear: (message: unknown) => void; status: (status: string, error?: Error) => void;
};
let channels: Fake[];
let close: Array<() => void>;
const client = () => ({
  channel(topic: string, options: unknown) {
    const fake = { topic, options, closed: false } as Fake;
    channels.push(fake);
    const self = {
      fake,
      on(kind: string, filter: { event: string }, hear: Fake["hear"]) {
        expect([kind, filter.event]).toEqual(["broadcast", "rows"]);
        fake.hear = hear;
        return self;
      },
      subscribe(status: Fake["status"]) { fake.status = status; return self; },
    };
    return self;
  },
  removeChannel: (channel: { fake: Fake }) => new Promise(done => close.push(() => { channel.fake.closed = true; done("ok"); })),
}) as unknown as Parameters<typeof listenToRowNotes>[0];
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const refused = new Error("Unauthorized: You do not have permissions to read from this Channel topic");
const spec = { scope: "walkthrough" as const, id: "w1", table: "annotation_comments" };

beforeEach(() => { channels = []; close = []; vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

it("joins the walk's private topic and passes on only its own table's notes", () => {
  const onNote = vi.fn();
  listenToRowNotes(client(), { ...spec, onNote });
  expect(channels[0]).toMatchObject({ topic: "rows:walkthrough:w1", options: { config: { private: true } } });
  const note = { table: "annotation_comments", op: "INSERT", rows: [{ id: "c1" }] };
  channels[0]!.hear({ payload: note });
  channels[0]!.hear({ payload: { ...note, table: "nodes" } });
  channels[0]!.hear({ payload: { table: "annotation_comments" } });
  channels[0]!.hear({});
  expect(onNote.mock.calls).toEqual([[note]]);
});

it("says when it is back after a break, not on the first join", () => {
  const onRejoined = vi.fn();
  listenToRowNotes(client(), { ...spec, onNote: vi.fn(), onRejoined });
  channels[0]!.status("SUBSCRIBED");
  expect(onRejoined).not.toHaveBeenCalled();
  channels[0]!.status("CHANNEL_ERROR", new Error("socket closed"));
  expect(close).toHaveLength(0);
  channels[0]!.status("SUBSCRIBED");
  expect(onRejoined).toHaveBeenCalledOnce();
});

it("asks a refused join again, ever more slowly", async () => {
  listenToRowNotes(client(), { ...spec, onNote: vi.fn() });
  for (const wait of [2_000, 8_000, 32_000]) {
    const before = channels.length;
    channels.at(-1)!.status("CHANNEL_ERROR", refused);
    await flush();
    close.at(-1)!();
    await vi.advanceTimersByTimeAsync(wait - 1);
    expect(channels).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(channels).toHaveLength(before + 1);
  }
});

it("waits for the old channel to close before it joins the same topic again", async () => {
  const same = client();
  const old = vi.fn();
  const stop = listenToRowNotes(same, { ...spec, onNote: old });
  stop();
  const stopSecond = listenToRowNotes(same, { ...spec, onNote: vi.fn() });
  await flush();
  expect(channels).toHaveLength(1);
  channels[0]!.hear({ payload: { table: "annotation_comments", op: "INSERT", rows: [{ id: "late" }] } });
  expect(old).not.toHaveBeenCalled();
  close[0]!();
  await flush();
  expect(channels).toHaveLength(2);
  // One that stops while it waits never joins.
  stopSecond();
  listenToRowNotes(same, { ...spec, onNote: vi.fn() })();
  await flush();
  close[1]!();
  await flush();
  expect(channels).toHaveLength(2);
});

it("shares one channel between two tables, and leaves only when both have stopped", () => {
  const c = client();
  const comments = vi.fn(), nodes = vi.fn(), joined = vi.fn();
  const stopComments = listenToRowNotes(c, { ...spec, onNote: comments });
  channels[0]!.status("SUBSCRIBED");
  const stopNodes = listenToRowNotes(c, { ...spec, table: "nodes", onNote: nodes, onJoined: joined });
  expect(channels).toHaveLength(1);
  channels[0]!.hear({ payload: { table: "nodes", op: "UPDATE", rows: [{ id: "n1" }] } });
  expect([comments.mock.calls.length, nodes.mock.calls.length]).toEqual([0, 1]);
  stopComments();
  expect(close).toHaveLength(0);
  channels[0]!.hear({ payload: { table: "nodes", op: "UPDATE", rows: [{ id: "n1" }] } });
  expect(nodes).toHaveBeenCalledTimes(2);
  stopNodes();
  return flush().then(() => {
    expect(joined).toHaveBeenCalledTimes(0);
    expect(close).toHaveLength(1);
  });
});

it("asks again when the server itself shuts the topic, as after a sign-out elsewhere", async () => {
  const onRejoined = vi.fn();
  listenToRowNotes(client(), { ...spec, onNote: vi.fn(), onRejoined });
  channels[0]!.status("SUBSCRIBED");
  channels[0]!.status("CLOSED");
  await flush();
  close.shift()!();
  await flush();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(channels).toHaveLength(2);
  channels[1]!.status("SUBSCRIBED");
  expect(onRejoined).toHaveBeenCalledOnce();
});

it("ends the wait at once when someone signs in again, and not for the same sign-in twice", async () => {
  let say: (event: string, session: { access_token: string } | null) => void = () => {};
  const setAuth = vi.fn(async () => {});
  const signedIn = Object.assign(client(), {
    auth: { onAuthStateChange: (hear: typeof say) => { say = hear; return { data: { subscription: { unsubscribe() {} } } }; } },
    realtime: { setAuth },
  }) as unknown as Parameters<typeof listenToRowNotes>[0];
  listenToRowNotes(signedIn, { ...spec, onNote: vi.fn() });
  say("INITIAL_SESSION", { access_token: "old" });
  for (const wait of [2_000, 8_000, 32_000]) {
    channels.at(-1)!.status("CHANNEL_ERROR", refused);
    await flush();
    close.shift()!();
    await vi.advanceTimersByTimeAsync(wait);
  }
  channels.at(-1)!.status("CHANNEL_ERROR", refused);
  await flush();
  close.shift()!();
  const asked = channels.length;
  say("SIGNED_OUT", null);
  await vi.advanceTimersByTimeAsync(10);
  expect(channels).toHaveLength(asked);
  say("SIGNED_IN", { access_token: "new" });
  await vi.advanceTimersByTimeAsync(10);
  expect(channels).toHaveLength(asked + 1);
  expect(setAuth).toHaveBeenCalled();
  channels.at(-1)!.status("SUBSCRIBED");
  say("SIGNED_IN", { access_token: "new" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(channels).toHaveLength(asked + 1);
});

it("reads what is new now and again while a network keeps live notes out", async () => {
  vi.stubGlobal("document", { visibilityState: "visible" });
  vi.stubGlobal("navigator", { onLine: true });
  const same = client();
  const rows = vi.fn();
  const comments = vi.fn();
  listenToRowNotes(same, { ...spec, table: "nodes", onNote: vi.fn(), onJoined: rows });
  const stop = listenToRowNotes(same, { ...spec, onNote: vi.fn(), onRejoined: comments });
  channels[0]!.status("CHANNEL_ERROR", new Error("socket closed"));
  await vi.advanceTimersByTimeAsync(8_000);
  expect([rows.mock.calls.length, comments.mock.calls.length]).toEqual([1, 1]);
  vi.stubGlobal("document", { visibilityState: "hidden" });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(rows).toHaveBeenCalledTimes(1);
  vi.stubGlobal("document", { visibilityState: "visible" });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(rows).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(20_000);
  expect([rows.mock.calls.length, comments.mock.calls.length]).toEqual([3, 2]);
  // Notes get through after all: no more reads of its own.
  channels[0]!.status("SUBSCRIBED");
  await vi.advanceTimersByTimeAsync(120_000);
  expect(rows).toHaveBeenCalledTimes(4);
  vi.unstubAllGlobals();
});

it("never reads in vain after a refused join", async () => {
  const onJoined = vi.fn();
  vi.stubGlobal("document", { visibilityState: "visible" });
  listenToRowNotes(client(), { ...spec, onNote: vi.fn(), onJoined });
  channels[0]!.status("CHANNEL_ERROR", refused);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(onJoined).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
