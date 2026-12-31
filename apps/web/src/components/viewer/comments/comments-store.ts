"use client";

import { workStorage } from "@/lib/work-storage";
import type { ImportedPdfAnnotationEditScopeIdentity } from "../pdf-imported-annotation-overlay-edit-context";
import { useEffect, useSyncExternalStore } from "react";
import { announceLocalRowAdded } from "@/lib/local-rows";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { createClient } from "@/utils/supabase/client";
import { listenToRowNotes } from "@/lib/row-notes";
import { notifyCommentMentionsAction } from "@/app/actions/annotation-comment-actions";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import {
  COMMENT_COLUMNS,
  mapCommentRow,
  mapPeopleRows,
  mergeComment,
  rowsKeepPins,
  type CommentPin,
  type ImportedCommentMark,
  type AnnotationComment,
  type CommentPerson,
  importedCommentSubtype,
} from "@/lib/annotation-comments";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { desktopHooks } from "@/lib/desktop/desktop-app";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { readKeptAccount } from "@/lib/desktop/kept-account";

// After Survey's useMarkComments. Other screens'
// comments arrive live. A new comment shows at once; with no connection it
// waits in this browser and is sent when the connection comes back (the
// client id makes a resend the same comment, never a second one). Edits,
// deletes and Resolve need a connection, as in Survey.

export type CommentsSnapshot = {
  status: "idle" | "loading" | "ready" | "error";
  comments: AnnotationComment[];
  people: CommentPerson[];
  userId: string | null;
  /** False on a database that does not keep a comment's spot yet. */
  keepsPins?: boolean;
};

type Outgoing = {
  ownerId: string;
  id: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  body: string;
  annotationId: string | null;
  importedMark?: ImportedCommentMark | null;
  pin?: CommentPin | null;
  threadId: string | null;
  mentions: string[];
  createdAt: string;
};

type Account = {
  id: string;
  sending: boolean;
  stopLive: () => void;
  /** Authors the people list was read again for, so each is asked about once. */
  askedFor: Set<string>;
};
type Entry = {
  snapshot: CommentsSnapshot;
  started: boolean;
  loadId: number;
  account: Account | null;
  stopAuth?: () => void;
  /** The last read got no answer: read again once the server is there. */
  missed?: boolean;
};

type Client = ReturnType<typeof createClient>;

const EMPTY: CommentsSnapshot = { status: "idle", comments: [], people: [], userId: null };
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
let client: Client | null = null;
const getClient = () => (client ??= createClient());

const outboxKey = (walkthroughId: string) => `walkthru:comment-outbox:${walkthroughId}`;

function readOutbox(walkthroughId: string): Outgoing[] {
  try {
    const raw = workStorage.getItem(outboxKey(walkthroughId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as Outgoing[]) : [];
  } catch {
    return [];
  }
}

// Keep the existing storage key. Ownerless legacy rows stay intact but
// cannot safely be attributed to whoever next opens this walkthrough.
function ownedBy(item: Outgoing, walkthroughId: string, ownerId: string) {
  return item?.ownerId === ownerId && item.walkthroughId === walkthroughId &&
    typeof item.id === "string" && typeof item.body === "string" && Array.isArray(item.mentions);
}

/** Count only drafts belonging to the account viewing this walkthrough. */
export function pendingCommentCount(walkthroughId: string): number {
  const account = entries.get(walkthroughId)?.account;
  return account ? readOutbox(walkthroughId).filter(item => ownedBy(item, walkthroughId, account.id)).length : 0;
}

function writeOutbox(walkthroughId: string, list: Outgoing[]) {
  if (list.length) workStorage.setItem(outboxKey(walkthroughId), JSON.stringify(list));
  else workStorage.removeItem(outboxKey(walkthroughId));
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    entry = { snapshot: EMPTY, started: false, account: null, loadId: 0 };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function update(walkthroughId: string, change: (snapshot: CommentsSnapshot) => CommentsSnapshot) {
  const entry = entryFor(walkthroughId);
  const { comments, people } = entry.snapshot;
  entry.snapshot = change(entry.snapshot);
  if (entry.snapshot.comments !== comments || entry.snapshot.people !== people) keepSoon(walkthroughId);
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

const KEEP_AFTER_MS = 1_000;
const keepTimers = new Map<string, ReturnType<typeof setTimeout>>();

function keepSoon(walkthroughId: string) {
  if (!desktopHooks.comments) return;
  clearTimeout(keepTimers.get(walkthroughId));
  keepTimers.set(walkthroughId, setTimeout(() => {
    keepTimers.delete(walkthroughId);
    void keepComments(walkthroughId);
  }, KEEP_AFTER_MS));
}

/** With no internet a kept walk shows the comments the server last sent. */
export async function keepComments(walkthroughId: string) {
  const { snapshot } = entryFor(walkthroughId);
  if (snapshot.status !== "ready" || !snapshot.userId) return;
  const { comments, people, keepsPins, userId } = snapshot;
  // One still to be sent waits in its own list.
  const sent = comments.filter((comment) => !comment.pending);
  await desktopHooks.comments?.keep(walkthroughId, { owner: userId, comments: sent, people, keepsPins }).catch(() => {});
}

function applyComment(walkthroughId: string, comment: AnnotationComment) {
  update(walkthroughId, (s) => ({ ...s, comments: mergeComment(s.comments, comment) }));
}

function pendingComment(item: Outgoing): AnnotationComment {
  return {
    id: item.id,
    walkthroughId: item.walkthroughId,
    threadId: item.threadId,
    annotationId: item.annotationId,
    importedMark: item.importedMark,
    pin: item.pin ?? null,
    floorId: item.floorId,
    pageIndex: item.pageIndex,
    authorId: item.ownerId,
    body: item.body,
    mentions: item.mentions,
    createdAt: item.createdAt,
    editedAt: null,
    deletedAt: null,
    resolvedAt: null,
    resolvedBy: null,
    pending: true,
  };
}

/** PostgREST's word for a function this database does not have yet. */
const FUNCTION_MISSING = "PGRST202";

/** A refusal from the database (no access, bad input), not a lost connection. */
function isRefusal(error: { code?: string } | null | undefined): boolean {
  return typeof error?.code === "string" && /^(42|22|23|P0)/.test(error.code);
}

/** The sign-in can't be renewed for want of a connection: not a sign-out. */
const isOutOfReach = (error: unknown) => (error as { name?: string } | null | undefined)?.name === "AuthRetryableFetchError";

type Identity = { id: string; token?: string };
const accountChanged = "Check your signed-in account and try again.";

// Verify the user for the exact credential that will dispatch the RPC.
// PostgREST otherwise consults the current session asynchronously and can
// pick up a different account between building the request and sending it.
async function verifiedIdentity(onSession?: (id: string) => void): Promise<Identity | null> {
  // With no connection a token that ran out is renewed over and over, for half
  // a minute, before anything answers.
  if (!serverReached()) throw new TypeError("Failed to fetch");
  const { auth } = getClient();
  const session = typeof auth.getSession === "function" ? await auth.getSession() : null;
  let current = session?.data.session;
  if (!current && isOutOfReach(session?.error)) throw session!.error;
  if (session && (!current?.access_token || !current.user?.id)) return null;
  if (current) onSession?.(current.user.id);
  let { data, error } = await auth.getUser(current?.access_token);
  // A computer whose clock runs behind takes a finished key for a good one.
  if (current && (error?.status === 401 || error?.status === 403) && /expired/i.test(error.message)) {
    const renewed = (await auth.refreshSession()).data.session;
    if (renewed?.user?.id === current.user.id) {
      current = renewed;
      ({ data, error } = await auth.getUser(renewed.access_token));
    }
  }
  if (error?.status === 401 || error?.status === 403) return null;
  if (error) throw error;
  if (!data.user?.id || (current && data.user.id !== current.user.id)) return null;
  return { id: data.user.id, token: current?.access_token };
}

// The signed-in account's own token, from the saved session: enough to read as
// that account, with no trip to the sign-in server for each live comment.
async function sessionIdentity(account: Account): Promise<Identity | null> {
  const { auth } = getClient();
  if (typeof auth.getSession !== "function") return { id: account.id };
  const { data } = await auth.getSession();
  if (data.session?.user?.id !== account.id || !data.session.access_token) return null;
  return { id: account.id, token: data.session.access_token };
}

function asUser<T extends { setHeader(name: string, value: string): unknown }>(request: T, identity: Identity): T {
  if (identity.token && typeof request.setHeader === "function") request.setHeader("Authorization", `Bearer ${identity.token}`);
  return request;
}

function active(walkthroughId: string, account: Account) {
  return entries.get(walkthroughId)?.account === account;
}

async function sendOutbox(walkthroughId: string, account: Account): Promise<string | null> {
  if (account.sending || !active(walkthroughId, account)) return null;
  // The server would refuse a comment on a walk it doesn't have yet.
  if (isNewWalk(walkthroughId)) return null;
  account.sending = true;
  let refused: string | null = null;
  const mine = (row: Outgoing) => ownedBy(row, walkthroughId, account.id);
  try {
    let item: Outgoing | undefined;
    while (active(walkthroughId, account) && (item = readOutbox(walkthroughId).find(mine))) {
      const identity = await verifiedIdentity();
      if (!active(walkthroughId, account) || identity?.id !== account.id) break;
      const args = {
        p_walkthrough_id: item.walkthroughId,
        p_floor_id: item.floorId,
        p_page_index: item.pageIndex,
        p_body: item.body,
        p_mentions: item.mentions,
        p_id: item.id,
      };
      const plain = () => getClient().rpc("add_annotation_comment", { ...args, p_annotation_id: item!.annotationId, p_thread_id: item!.threadId });
      const request = item.importedMark && !item.threadId
        ? getClient().rpc("add_imported_shape_comment", { ...args, p_imported_mark: item.importedMark })
        : item.pin && !item.threadId
          ? getClient().rpc("add_page_comment_pin", { ...args, p_pin_x: item.pin.x, p_pin_y: item.pin.y })
          : plain();
      let { data, error } = await asUser(request, identity);
      // A database that can't keep the spot yet still gets the words, on the page.
      if (item.pin && error?.code === FUNCTION_MISSING) ({ data, error } = await asUser(plain(), identity));
      if (error && !isRefusal(error)) break; // Offline: try again when back online.
      const sentId = item.id;
      writeOutbox(walkthroughId, readOutbox(walkthroughId).filter((other) => !mine(other) || other.id !== sentId));
      if (!active(walkthroughId, account)) break;
      if (error) {
        refused = failureWords("Could not post the comment", error);
        update(walkthroughId, (s) => ({ ...s, comments: s.comments.filter((c) => c.id !== sentId) }));
        continue;
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (row) applyComment(walkthroughId, mapCommentRow(row as Record<string, unknown>));
      if (item.mentions.length) {
        void notifyCommentMentionsAction({ walkthroughId, commentId: item.id }).catch(() => undefined);
      }
    }
  } catch {
    // Auth and transport failures leave the same draft queued for retry.
  } finally {
    account.sending = false;
  }
  return refused;
}

function clearAccount(walkthroughId: string, entry: Entry) {
  const old = entry.account;
  entry.account = null;
  old?.stopLive();
  update(walkthroughId, () => ({ ...EMPTY, status: "loading" }));
}

/**
 * No answer: a walk kept on this computer still shows its comments and takes
 * new ones. They are sent only once the server has said who is signed in.
 */
async function showKept(walkthroughId: string, entry: Entry, signedIn: string | null, current: () => boolean) {
  const userId = signedIn ?? readKeptAccount()?.user?.id;
  if (!userId || !desktopHooks.comments) return;
  const kept = await desktopHooks.comments.read(walkthroughId).catch(() => null);
  if (!current() || !kept || (kept.owner && kept.owner !== userId)) return;
  if (entry.account && entry.account.id !== userId) return;
  if (!entry.account) openAccount(walkthroughId, entry, userId);
  const waiting = readOutbox(walkthroughId).filter((item) => ownedBy(item, walkthroughId, userId)).map(pendingComment);
  update(walkthroughId, () => ({
    status: "ready",
    comments: [...kept.comments, ...waiting].reduce(mergeComment, [] as AnnotationComment[]),
    people: kept.people,
    userId,
    keepsPins: kept.keepsPins,
  }));
}

function openAccount(walkthroughId: string, entry: Entry, userId: string) {
  const account: Account = { id: userId, sending: false, stopLive: () => undefined, askedFor: new Set() };
  entry.account = account;
  account.stopLive = subscribeLive(walkthroughId, account);
}

async function load(walkthroughId: string, entry: Entry) {
  const loadId = ++entry.loadId;
  entry.missed = false;
  const current = () => entries.get(walkthroughId) === entry && entry.loadId === loadId;
  const supabase = getClient();
  if (!entry.account) update(walkthroughId, () => ({ ...EMPTY, status: "loading" }));
  let signedIn: string | null = null;
  try {
    const identity = await verifiedIdentity(id => {
      signedIn = id;
      // Cached session data can invalidate the old identity, but it cannot
      // grant access to drafts until the server verifies the token.
      if (current() && entry.account && entry.account.id !== id) clearAccount(walkthroughId, entry);
    });
    if (!current()) return;
    if (!identity) {
      clearAccount(walkthroughId, entry);
      update(walkthroughId, () => ({ ...EMPTY, status: "error" }));
      return;
    }
    const userId = identity.id;
    if (entry.account?.id !== userId) {
      entry.account?.stopLive();
      update(walkthroughId, () => ({ ...EMPTY, userId, status: "loading" }));
      openAccount(walkthroughId, entry, userId);
    }
    const account = entry.account!;
    const [list, who] = await Promise.all([
      readCuePages((start, end) =>
        asUser(supabase.from("annotation_comments").select(COMMENT_COLUMNS)
          .eq("walkthrough_id", walkthroughId).order("created_at", { ascending: true }).order("id")
          .range(start, end), identity)),
      asUser(supabase.rpc("annotation_comment_people", { p_walkthrough_id: walkthroughId }), identity),
    ]);
    if (!current()) return;
    if (list.error) throw list.error;
    // Names that did not come: the ones known stay, and all are read again with
    // the server back. Without them everyone read "Former member".
    if (who.error) entry.missed = true;
    const people = who.error ? entry.snapshot.people : mapPeopleRows(who.data);
    const listed = list.data as unknown as Array<Record<string, unknown>>;
    const loaded = listed.map(mapCommentRow);
    const waiting = readOutbox(walkthroughId)
      .filter((item) => ownedBy(item, walkthroughId, userId) && !loaded.some((c) => c.id === item.id))
      .map(pendingComment);
    update(walkthroughId, (s) => ({
      status: "ready",
      // Only this account's live rows may supersede the loaded copy.
      comments: s.comments.filter((c) => !c.pending).reduce(mergeComment, [...loaded, ...waiting].reduce(mergeComment, [] as AnnotationComment[])),
      people,
      userId,
      keepsPins: rowsKeepPins(listed),
    }));
    await sendOutbox(walkthroughId, account);
  } catch {
    if (current()) entry.missed = true;
    if (current() && entry.snapshot.status === "loading") await showKept(walkthroughId, entry, signedIn, current);
    if (current()) update(walkthroughId, (s) => (s.status === "ready" ? s : { ...s, status: s.comments.length ? "ready" : "error" }));
  }
}

const HIDDEN_PAUSE_GRACE_MS = 15_000;
const READ_GATHER_MS = 60;
const READ_CHUNK = 100;
const READ_RETRY_MS = 1_500;
const READ_RETRIES = 3;

function subscribeLive(walkthroughId: string, account: Account): () => void {
  const supabase = getClient();
  if (typeof supabase.channel !== "function") return () => undefined;
  let stopNotes: (() => void) | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let paused = false;
  let disposed = false;
  const live = () => !disposed && active(walkthroughId, account);
  const reload = () => { if (live()) void load(walkthroughId, entryFor(walkthroughId)); };

  // The database says which comments changed; read those rows, once for all
  // the notes that arrive together.
  const changed = new Set<string>();
  let readTimer: ReturnType<typeof setTimeout> | null = null;
  const readSoon = (failures = 0) => {
    readTimer ??= setTimeout(() => {
      readTimer = null;
      void readChanged(failures);
    }, failures ? READ_RETRY_MS * failures : READ_GATHER_MS);
  };
  const readChanged = async (failures: number) => {
    const ids = [...changed].slice(0, READ_CHUNK);
    if (!ids.length || !live()) return;
    for (const id of ids) changed.delete(id);
    try {
      const identity = await sessionIdentity(account);
      // Another account signed in: its own load follows.
      if (!identity || !live()) return;
      const { data, error } = await asUser(
        supabase.from("annotation_comments").select(COMMENT_COLUMNS).eq("walkthrough_id", walkthroughId).in("id", ids),
        identity,
      );
      if (!live()) return;
      if (error) throw error;
      const read = (data as unknown as Array<Record<string, unknown>>).map(mapCommentRow);
      for (const comment of read) applyComment(walkthroughId, comment);
      void nameAuthors(walkthroughId, read.map(({ authorId }) => authorId));
      if (changed.size) readSoon();
    } catch {
      // Still unread. A lost connection reloads everything when it is back.
      if (!live() || failures >= READ_RETRIES) return;
      for (const id of ids) changed.add(id);
      readSoon(failures + 1);
    }
  };

  const detach = () => {
    stopNotes?.();
    stopNotes = null;
  };

  const attach = () => {
    if (disposed || stopNotes) return;
    stopNotes = listenToRowNotes(supabase, {
      scope: "walkthrough",
      id: walkthroughId,
      table: "annotation_comments",
      onNote: ({ op, rows }) => {
        // Comments are marked deleted, never removed, so a DELETE is the walk going.
        if (op === "DELETE" || !live()) return;
        for (const { id } of rows) if (id) changed.add(id);
        if (changed.size) readSoon();
      },
      onRejoined: reload,
    });
  };

  const onVisibilityChange = () => {
    if (disposed || typeof document === "undefined") return;
    if (document.visibilityState === "hidden") {
      if (!stopNotes || hideTimer !== null) return;
      hideTimer = setTimeout(() => {
        hideTimer = null;
        if (disposed || document.visibilityState !== "hidden") return;
        paused = true;
        detach();
      }, HIDDEN_PAUSE_GRACE_MS);
      return;
    }
    if (hideTimer !== null) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (!stopNotes) {
      const wasPaused = paused;
      paused = false;
      attach();
      if (wasPaused) reload();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  if (typeof document === "undefined" || document.visibilityState !== "hidden") {
    attach();
  } else {
    paused = true;
  }

  return () => {
    disposed = true;
    if (hideTimer !== null) clearTimeout(hideTimer);
    if (readTimer !== null) clearTimeout(readTimer);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    detach();
  };
}

export function startComments(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  if (entry.started) return;
  entry.started = true;
  const { auth } = getClient();
  if (typeof auth.onAuthStateChange === "function") {
    const { data } = auth.onAuthStateChange((event, session) => {
      // Said with no session too when the token couldn't be renewed for want of
      // a connection. Who is signed in is for load() to find out.
      if (event === "INITIAL_SESSION" && !session) return;
      if (entries.get(walkthroughId) !== entry || (session && session.user.id === entry.account?.id)) return;
      entry.loadId++;
      clearAccount(walkthroughId, entry);
      if (!session) {
        update(walkthroughId, () => ({ ...EMPTY, status: "error" }));
        return;
      }
      // Leave Supabase's auth callback before querying auth again.
      const version = entry.loadId;
      queueMicrotask(() => {
        if (entries.get(walkthroughId) === entry && entry.loadId === version) void load(walkthroughId, entry);
      });
    });
    entry.stopAuth = () => data.subscription.unsubscribe();
  }
  void load(walkthroughId, entry);
}

/** The panel's Try again, after a list that could not be read. */
export function readCommentsAgain(walkthroughId: string) {
  const entry = entries.get(walkthroughId);
  if (!entry?.started) return;
  update(walkthroughId, (s) => ({ ...s, status: "loading" }));
  void load(walkthroughId, entry);
}

export function stopComments(walkthroughId: string) {
  const entry = entries.get(walkthroughId);
  if (!entry) return;
  entry.stopAuth?.();
  entry.account?.stopLive();
  entries.delete(walkthroughId);
  listeners.delete(walkthroughId);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) {
      if (!entry.started) continue;
      void load(walkthroughId, entry);
    }
  });
  // A Wi-Fi with no internet that comes good says nothing of its own.
  subscribeServerReached(() => {
    if (!serverReached()) return;
    for (const [walkthroughId, entry] of entries) {
      if (entry.started && entry.missed) void load(walkthroughId, entry);
    }
  });
  // A comment whose send failed while the browser stayed online (#1002).
  retryWhileOnline(() => {
    for (const [walkthroughId, entry] of entries) {
      if (!entry.started || !entry.account || pendingCommentCount(walkthroughId) === 0) continue;
      void sendOutbox(walkthroughId, entry.account);
    }
  });
}

/** Posts a comment or reply. Resolves with an error message, or null once it is posted or queued. */
export async function postComment(input: Omit<Outgoing, "id" | "createdAt" | "ownerId">): Promise<string | null> {
  const entry = entries.get(input.walkthroughId);
  const account = entry?.account;
  if (!account) return accountChanged;
  // A shared login can change in another tab before its auth event reaches
  // this composer. Never attach that new text to the previous author's queue.
  const { auth } = getClient();
  const item: Outgoing = { ...input, ownerId: account.id, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  const hasSession = typeof auth.getSession === "function";
  let owner: string | undefined;
  if (!serverReached()) {
    owner = account.id;
    applyComment(input.walkthroughId, pendingComment(item));
  } else if (hasSession) {
    const result = await auth.getSession().catch(() => null);
    const session = result?.data.session;
    // An hour with no connection ends the token, not the sign-in.
    owner = isOutOfReach(result?.error) ? account.id : session?.access_token ? session.user?.id : undefined;
  } else {
    // A getUser-only client may take a round trip. Preview locally but
    // never persist a row under a stale identity while that check runs.
    applyComment(input.walkthroughId, pendingComment(item));
    owner = (await verifiedIdentity().catch(() => null))?.id;
  }
  if (!active(input.walkthroughId, account)) return accountChanged;
  if (owner !== account.id) {
    clearAccount(input.walkthroughId, entry);
    void load(input.walkthroughId, entry);
    return accountChanged;
  }
  writeOutbox(input.walkthroughId, [...readOutbox(input.walkthroughId), item]);
  announceLocalRowAdded();
  if (hasSession) applyComment(input.walkthroughId, pendingComment(item));
  return sendOutbox(input.walkthroughId, account);
}

async function callRow(walkthroughId: string, fn: string, args: Record<string, unknown>, fallback: string) {
  const account = entries.get(walkthroughId)?.account;
  if (!account) return accountChanged;
  let identity: Identity | null;
  try {
    identity = await verifiedIdentity();
  } catch (error) {
    return failureWords(fallback, error);
  }
  if (identity?.id !== account.id || !active(walkthroughId, account)) return accountChanged;
  const { data, error } = await asUser(getClient().rpc(fn, args), identity);
  if (!active(walkthroughId, account)) return accountChanged;
  if (error) return failureWords(fallback, error);
  const row = Array.isArray(data) ? data[0] : data;
  if (row) applyComment(walkthroughId, mapCommentRow(row as Record<string, unknown>));
  return null;
}

export const editComment = (walkthroughId: string, commentId: string, body: string, mentions: string[]) =>
  callRow(walkthroughId, "edit_annotation_comment", { p_comment_id: commentId, p_body: body, p_mentions: mentions }, "Could not save the change.");

export const deleteComment = (walkthroughId: string, commentId: string) =>
  callRow(walkthroughId, "delete_annotation_comment", { p_comment_id: commentId }, "Could not delete the comment.");

export const setCommentResolved = (walkthroughId: string, commentId: string, resolved: boolean) =>
  callRow(
    walkthroughId,
    "set_annotation_comment_resolved",
    { p_comment_id: commentId, p_resolved: resolved },
    resolved ? "Could not resolve the thread." : "Could not reopen the thread.",
  );

/** Puts a page comment on another spot: there at once, back where it was if that can't be saved. */
export async function moveCommentPin(walkthroughId: string, comment: AnnotationComment, pin: CommentPin): Promise<string | null> {
  applyComment(walkthroughId, { ...comment, pin });
  const refused = await callRow(
    walkthroughId,
    "move_page_comment_pin",
    { p_comment_id: comment.id, p_pin_x: pin.x, p_pin_y: pin.y },
    "Could not move the comment.",
  );
  if (refused) applyComment(walkthroughId, comment);
  return refused;
}

export function useComments(walkthroughId: string, enabled: boolean): CommentsSnapshot {
  useEffect(() => {
    if (enabled && walkthroughId) startComments(walkthroughId);
  }, [enabled, walkthroughId]);
  return useSyncExternalStore(
    (listener) => {
      if (!enabled) return () => undefined;
      let set = listeners.get(walkthroughId);
      if (!set) listeners.set(walkthroughId, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    () => (enabled ? entryFor(walkthroughId).snapshot : EMPTY),
    () => EMPTY,
  );
}

/**
 * Reads the walk's people again when a mark or a comment is by someone who came
 * after they were read, such as a guest opening an edit link: that person was
 * "Someone" until a reload (KAL-1017).
 */
export async function nameAuthors(walkthroughId: string, authorIds: readonly (string | null | undefined)[]) {
  const { account, snapshot } = entryFor(walkthroughId);
  if (!account || snapshot.status !== "ready") return;
  const asked = account.askedFor;
  const known = new Set([OWN_AUTHOR, account.id, ...snapshot.people.map(({ id }) => id)]);
  const missing = authorIds.filter((id): id is string => Boolean(id) && !known.has(id!) && !asked.has(id!));
  if (!missing.length) return;
  for (const id of missing) asked.add(id);
  try {
    const identity = await sessionIdentity(account);
    if (!identity || !active(walkthroughId, account)) return;
    const { data, error } = await asUser(
      getClient().rpc("annotation_comment_people", { p_walkthrough_id: walkthroughId }),
      identity,
    );
    if (!active(walkthroughId, account)) return;
    if (error) throw error;
    update(walkthroughId, (s) => ({ ...s, people: mapPeopleRows(data) }));
  } catch {
    // Asked again the next time one of them shows up.
    for (const id of missing) asked.delete(id);
  }
}

/** `useComments`, with a name ready for everyone whose marks are listed. */
export function useAuthorNames(walkthroughId: string, enabled: boolean, authorIds: readonly string[]): CommentsSnapshot {
  const comments = useComments(walkthroughId, enabled);
  const { status } = comments;
  const key = [...new Set(authorIds)].sort().join(",");
  useEffect(() => {
    if (enabled && status === "ready" && key) void nameAuthors(walkthroughId, key.split(","));
  }, [enabled, key, status, walkthroughId]);
  return comments;
}

export function getCommentsSnapshot(walkthroughId: string): CommentsSnapshot {
  return entryFor(walkthroughId).snapshot;
}

export function resetCommentsStore() {
  for (const id of entries.keys()) stopComments(id);
  listeners.clear();
  client = null;
}

// Ask the Comments tab to open on a mark (from the mark menu) or a page.
export const OPEN_COMMENTS_EVENT = "walkthru:open-comments";
export type OpenCommentsRequest = {
  walkthroughId: string;
  annotationId: string | null;
  importedMark?: ImportedCommentMark | null;
  floorId: string;
  pageIndex: number;
  /** Shows this comment in the list instead of starting one. */
  commentId?: string;
};
export function requestOpenComments(request: OpenCommentsRequest) {
  window.dispatchEvent(new CustomEvent<OpenCommentsRequest>(OPEN_COMMENTS_EVENT, { detail: request }));
}


export function requestImportedShapeComments(
  scope: ImportedPdfAnnotationEditScopeIdentity | null,
  annotation: { id: string; subtype: string },
) {
  const subtype = importedCommentSubtype(annotation.subtype);
  if (!scope || !subtype) return;
  const { walkthroughId, floorId, pageIndex, assetId, sourceAssetId } = scope;
  requestOpenComments({
    walkthroughId, floorId, pageIndex, annotationId: null,
    importedMark: { assetId, sourceAssetId, sourceId: annotation.id, subtype },
  });
}
