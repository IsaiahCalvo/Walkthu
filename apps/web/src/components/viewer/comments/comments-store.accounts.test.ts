// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { editComment, getCommentsSnapshot, pendingCommentCount, postComment, readCommentsAgain, resetCommentsStore, startComments, stopComments } from "./comments-store";

import { mapCommentRow } from "@/lib/annotation-comments";
import { desktopHooks, type KeptComments } from "@/lib/desktop/desktop-app";

const walk = "walk";
const key = "walkthru:comment-outbox:" + walk;
const input = { walkthroughId: walk, floorId: "f", pageIndex: 0, body: "A offline", annotationId: null, threadId: null, mentions: ["other"] };
const failed = { data: null, error: { code: "", message: "Failed to fetch" } };
const row = (user: string, body = user, id = user) => ({
  id, body, author_id: user, walkthrough_id: walk, floor_id: "f", created_at: "2026-01-01", page_index: 0,
});
type Session = { user: { id: string }; access_token: string };
type AuthListener = (event: string, session: Session | null) => void;
const session = (): Session | null => user ? { user: { id: user }, access_token: "token-" + user } : null;
let user: string | null;
let supportsSession: boolean;
let sessionError: Error | null;
const authListeners = new Set<AuthListener>();
type Note = { payload: { table: string; op: string; rows: { id: string }[] } };
const channels: ((message: Note) => void)[] = [];
const note = (id: string, op = "INSERT"): Note => ({ payload: { table: "annotation_comments", op, rows: [{ id }] } });
const list = vi.fn(), changedRows = vi.fn(), send = vi.fn(), mention = vi.fn(), getUser = vi.fn(), beforeDispatch = vi.fn();
vi.mock("@/app/actions/annotation-comment-actions", () => ({ notifyCommentMentionsAction: (...args: unknown[]) => mention(...args) }));
vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ dbSchema: "walkthru" }) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: supportsSession ? async () => (sessionError ? { data: { session: null }, error: sessionError } : { data: { session: session() } }) : undefined,
      getUser: (token?: string) => getUser(token),
      onAuthStateChange(listener: AuthListener) {
        authListeners.add(listener);
        return { data: { subscription: { unsubscribe: () => authListeners.delete(listener) } } };
      },
    },
    from: () => ({
      select() { return this; }, eq() { return this; }, order() { return this; },
      range() { return list(user); },
      in(_column: string, ids: string[]) { return changedRows(user, ids); },
    }),
    rpc(fn: string, args: Record<string, unknown>) {
      if (fn === "annotation_comment_people") return Promise.resolve({ data: [{ user_id: user }] });
      let pinned: string | null = null;
      // PostgREST looks up its bearer token when dispatching the request.
      return {
        setHeader(name: string, value: string) {
          if (name.toLowerCase() === "authorization") pinned = value.replace("Bearer token-", "");
          return this;
        },
        then(resolve: (value: unknown) => void, reject: (error: unknown) => void) {
          return Promise.resolve().then(() => { beforeDispatch(); return send(pinned ?? user, fn, args); }).then(resolve, reject);
        },
      };
    },
    channel: () => ({
      on(_event: string, _opts: object, callback: typeof channels[number]) { channels.push(callback); return this; },
      subscribe() { return this; },
    }),
    removeChannel: async () => "ok",
  }),
}));

const snapshot = () => getCommentsSnapshot(walk);
const online = () => window.dispatchEvent(new Event("online"));
async function flush() { for (let i = 0; i < 48; i++) await Promise.resolve(); }
async function start() { startComments(walk); await flush(); }
function change(next: string | null) {
  user = next;
  for (const listener of authListeners) listener(next ? "SIGNED_IN" : "SIGNED_OUT", session());
}
function paused<T>() {
  let resolve!: (value: T) => void;
  const result = new Promise<T>(done => { resolve = done; });
  return { result, resolve };
}
beforeEach(() => {
  window.localStorage.clear();
  user = "A";
  supportsSession = true;
  sessionError = null;
  channels.length = 0;
  list.mockResolvedValue({ data: [], error: null });
  changedRows.mockImplementation(async (_user: string, ids: string[]) => ({ data: ids.map(id => row(id)), error: null }));
  mention.mockResolvedValue({});
  getUser.mockImplementation(async () => ({ data: { user: session()?.user ?? null } }));
  send.mockImplementation(async (author: string, _fn: string, args: {p_body: string; p_id: string}) =>
    ({ data: row(author, args.p_body, args.p_id), error: null }));
});
afterEach(() => {
  resetCommentsStore();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  authListeners.clear();
});

it("reconnects as B without disclosing or sending A's queued comment, then sends it once as A", async () => {
  await start();
  send.mockResolvedValueOnce(failed);
  expect(await postComment(input)).toBeNull();
  const id = snapshot().comments[0]!.id;
  expect(pendingCommentCount(walk)).toBe(1);
  user = "B"; // reconnect after an account switch in another tab
  online();
  await flush();
  expect(send).toHaveBeenCalledTimes(1);
  expect(mention).not.toHaveBeenCalled();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [], people: [{ id: "B" }] });
  expect(pendingCommentCount(walk)).toBe(0);
  expect(await postComment({ ...input, body: "B own", mentions: [] })).toBeNull();
  expect(send.mock.calls[1]?.[0]).toBe("B");
  expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(1);
  change("A");
  await flush();
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[2]).toEqual(["A", "add_annotation_comment", expect.objectContaining({ p_id: id, p_body: input.body })]);
  expect(mention).toHaveBeenCalledOnce();
  expect(localStorage.getItem(key)).toBeNull();
  expect(snapshot().comments.map(c => c.body)).toEqual([input.body]);
});

it("preserves legacy unowned comments and skips mismatched walks, even when posting a new comment", async () => {
  const legacy = { ...input, id: "old", createdAt: "2026-01-01" };
  const saved = [legacy, { ...legacy, id: "other", ownerId: "A", walkthroughId: "other" }];
  localStorage.setItem(key, JSON.stringify(saved));
  await start();
  expect(send).not.toHaveBeenCalled();
  expect(snapshot().comments).toHaveLength(0);
  expect(pendingCommentCount(walk)).toBe(0);
  await postComment({ ...input, body: "new" });
  expect(send).toHaveBeenCalledOnce();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(saved);
});

it("clears on sign-out, rejects unknown authors and ignores old realtime events", async () => {
  list.mockResolvedValueOnce({ data: [row("A")], error: null });
  await start();
  const obsolete = channels[0]!;
  change(null);
  expect(snapshot()).toMatchObject({ userId: null, comments: [], people: [] });
  expect(await postComment(input)).toBeTruthy();
  expect(localStorage.getItem(key)).toBeNull();
  change("B");
  await flush();
  expect(channels).toHaveLength(2);
  obsolete(note("A"));
  await new Promise(done => setTimeout(done, 90));
  expect(changedRows).not.toHaveBeenCalled();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [] });
  channels.at(-1)!(note("B"));
  await vi.waitFor(() => expect(snapshot().comments.map(c => c.authorId)).toEqual(["B"]));
  stopComments(walk);
  expect(authListeners.size).toBe(0);
});

it.each(["stop", "switch", "online"])("ignores stale comment and people loads after %s", async mode => {
  const slow = paused<unknown>();
  list.mockReturnValueOnce(slow.result);
  await start();
  if (mode === "stop") { stopComments(walk); user = "B"; await start(); }
  if (mode === "switch") change("B");
  if (mode === "online") { user = "B"; online(); }
  await flush();
  slow.resolve({ data: [row("A")], error: null });
  await flush();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [], people: [{ id: "B" }] });
});

it("never sends a signed-out or unverified queue, including when the session user mismatches the token", async () => {
  await start();
  send.mockResolvedValueOnce(failed);
  await postComment(input);
  stopComments(walk);
  user = null;
  await start();
  user = "B";
  getUser.mockResolvedValue({ data: { user: { id: "A" } } });
  online();
  await flush();
  expect(send).toHaveBeenCalledOnce();
  expect(snapshot().comments).toEqual([]);
  expect(localStorage.getItem(key)).toContain(input.body);
});

it("ignores a late A response and keeps queued replies separate while B posts", async () => {
  await start();
  const slow = paused<unknown>();
  send.mockReturnValueOnce(slow.result);
  const posting = postComment(input);
  await flush();
  const id = snapshot().comments[0]!.id;
  await postComment({ ...input, threadId: "thread", body: "A reply" });
  change("B");
  await flush();
  expect(await postComment({ ...input, mentions: [], body: "B own" })).toBeNull();
  expect(send.mock.calls[1]?.[0]).toBe("B");
  slow.resolve({ data: row("A", input.body, id), error: null });
  await posting;
  expect(mention).not.toHaveBeenCalled();
  expect(snapshot().comments.map(c => c.body)).toEqual(["B own"]);
  expect(localStorage.getItem(key)).toContain("A reply");
});

it("ignores an old edit response after B signs in", async () => {
  await start();
  const slow = paused<unknown>();
  send.mockReturnValueOnce(slow.result);
  const editing = editComment(walk, "a", "A edit", []);
  await flush();
  change("B");
  await flush();
  slow.resolve({ data: row("A", "A edit"), error: null });
  await editing;
  expect(snapshot()).toMatchObject({ userId: "B", comments: [] });
});

it("does not queue new B text under a stale A snapshot before receiving an auth event", async () => {
  await start();
  user = "B";
  expect(await postComment({ ...input, body: "B unconfirmed" })).toBeTruthy();
  expect(localStorage.getItem(key)).toBeNull();
  expect(send).not.toHaveBeenCalled();
  expect(snapshot().comments).toHaveLength(0);
});

it("hides the old account even if verifying the changed account fails offline", async () => {
  list.mockResolvedValueOnce({ data: [row("A")], error: null });
  await start();
  user = "B";
  getUser.mockRejectedValueOnce(new Error("offline"));
  online();
  await flush();
  expect(snapshot()).toMatchObject({ userId: null, comments: [], people: [] });
});

it("pins the verified sender when the shared session changes at PostgREST dispatch", async () => {
  await start();
  beforeDispatch.mockImplementationOnce(() => change("B"));
  await postComment(input);
  await flush();
  expect(send.mock.calls[0]?.[0]).toBe("A");
  expect(mention).not.toHaveBeenCalled();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [] });
});

it("supports offline imported comments in memory without storing a token or leaking them to B", async () => {
  await start();
  // The web-storage setup supplies an object with own methods on Node
  // versions that expose no usable localStorage to jsdom.
  const store = window.localStorage;
  const target: Storage = Object.hasOwn(store, "setItem") ? store : Object.getPrototypeOf(store);
  const storage = vi.spyOn(target, "setItem").mockImplementation(() => { throw new Error("Storage full"); });
  getUser.mockRejectedValueOnce(new Error("offline"));
  await postComment({ ...input, importedMark: { assetId: "a", sourceAssetId: "s", sourceId: "8R", subtype: "Square" } });
  expect(snapshot().comments[0]).toMatchObject({ authorId: "A", pending: true });
  expect(storage).toHaveBeenCalledWith(key, expect.stringContaining(input.body));
  expect(storage.mock.calls[0]?.[1]).not.toContain("token-");
  change("B");
  await flush();
  expect(snapshot().comments).toHaveLength(0);
  expect(send).not.toHaveBeenCalled();
  change("A");
  await flush();
  expect(send.mock.calls[0]?.slice(0, 2)).toEqual(["A", "add_imported_shape_comment"]);
  expect(pendingCommentCount(walk)).toBe(0);
});

it("rejects a stale composer with a getUser-only client while keeping the immediate preview", async () => {
  supportsSession = false;
  await start();
  user = "B";
  const posting = postComment({ ...input, body: "B unconfirmed" });
  expect(snapshot().comments[0]?.pending).toBe(true);
  expect(await posting).toBeTruthy();
  await flush();
  expect(send).not.toHaveBeenCalled();
  expect(localStorage.getItem(key)).toBeNull();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [] });
});

it("reads the comments that changed once, and again when that read fails", async () => {
  await start();
  const hear = channels.at(-1)!;
  changedRows.mockResolvedValueOnce(failed);
  hear(note("one"));
  hear(note("two", "UPDATE"));
  hear(note("gone", "DELETE"));
  await vi.waitFor(() => expect(changedRows).toHaveBeenCalledTimes(1));
  expect(changedRows).toHaveBeenLastCalledWith("A", ["one", "two"]);
  expect(snapshot().comments).toEqual([]);
  await vi.waitFor(() => expect(snapshot().comments.map(c => c.id).sort()).toEqual(["one", "two"]), { timeout: 4_000 });
  expect(changedRows).toHaveBeenCalledTimes(2);
});

it("drops a live comment that arrives after the account changed", async () => {
  await start();
  const slow = paused<unknown>();
  changedRows.mockReturnValueOnce(slow.result);
  channels.at(-1)!(note("secret"));
  await vi.waitFor(() => expect(changedRows).toHaveBeenCalledOnce());
  change("B");
  await flush();
  slow.resolve({ data: [row("secret")], error: null });
  await flush();
  expect(snapshot()).toMatchObject({ userId: "B", comments: [] });
});

const outOfReach = () => Object.assign(new Error("Failed to fetch"), { name: "AuthRetryableFetchError", status: 0 });

it("shows a kept walk's comments with no internet, takes a new one, and sends it once back", async () => {
  const kept = { owner: "A", comments: [mapCommentRow(row("B", "Kept", "one"))], people: [{ id: "B", name: "Bea", email: null }] };
  const keep = vi.fn(async (_walk: string, _comments: KeptComments) => undefined);
  desktopHooks.comments = { keep, read: async () => kept };
  try {
    getUser.mockRejectedValue(outOfReach());
    await start();
    expect(snapshot()).toMatchObject({ status: "ready", userId: "A", people: [{ id: "B" }] });
    expect(snapshot().comments.map(c => c.body)).toEqual(["Kept"]);
    expect(await postComment(input)).toBeNull();
    expect(snapshot().comments.map(c => [c.body, c.pending ?? false])).toEqual([["Kept", false], ["A offline", true]]);
    expect(send).not.toHaveBeenCalled();
    // Opened again before the connection came back: both are there.
    stopComments(walk);
    await start();
    expect(snapshot().comments.map(c => c.body).sort()).toEqual(["A offline", "Kept"]);
    vi.useFakeTimers();
    getUser.mockImplementation(async () => ({ data: { user: session()?.user ?? null } }));
    list.mockResolvedValue({ data: [row("B", "Kept", "one")], error: null });
    online();
    await flush();
    expect(send).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(keep.mock.lastCall![1]).toMatchObject({ owner: "A" });
    expect(keep.mock.lastCall![1].comments).toHaveLength(2);
  } finally {
    vi.useRealTimers();
    delete desktopHooks.comments;
  }
});

it("never shows one account's kept comments to another", async () => {
  desktopHooks.comments = { keep: async () => undefined, read: async () => ({ owner: "B", comments: [mapCommentRow(row("B"))], people: [] }) };
  try {
    getUser.mockRejectedValue(outOfReach());
    await start();
    expect(snapshot()).toMatchObject({ status: "error", userId: null, comments: [] });
  } finally {
    delete desktopHooks.comments;
  }
});

it("still takes a comment, and says why an edit can't be saved, once the token has run out with no internet", async () => {
  list.mockResolvedValue({ data: [row("A", "Mine", "one")], error: null });
  await start();
  sessionError = outOfReach();
  getUser.mockRejectedValue(outOfReach());
  expect(await postComment(input)).toBeNull();
  expect(snapshot().comments.map(c => c.body).sort()).toEqual(["A offline", "Mine"]);
  expect(await editComment(walk, "one", "Changed", [])).toBe(
    "Could not save the change. We can’t reach the server. Check your connection and try again.",
  );
  // A connection event that comes too early changes nothing on screen.
  online();
  await flush();
  expect(snapshot().comments).toHaveLength(2);
});

it("reads the comments again when asked, after they could not be read", async () => {
  list.mockResolvedValueOnce({ data: null, error: new Error("500") });
  await start();
  expect(snapshot().status).toBe("error");
  list.mockResolvedValue({ data: [row("A", "Back", "one")], error: null });
  readCommentsAgain(walk);
  expect(snapshot().status).toBe("loading");
  await flush();
  expect(snapshot().status).toBe("ready");
  expect(snapshot().comments.map(c => c.body)).toEqual(["Back"]);
});
