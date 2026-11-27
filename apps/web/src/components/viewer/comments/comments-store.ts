"use client";

import type { ImportedPdfAnnotationEditScopeIdentity } from "../pdf-imported-annotation-overlay-edit-context";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { getPublicSupabaseEnv } from "@/lib/env";
import { notifyCommentMentionsAction } from "@/app/actions/annotation-comment-actions";
import {
  COMMENT_COLUMNS,
  mapCommentRow,
  mergeComment,
  type ImportedCommentMark,
  type AnnotationComment,
  type CommentPerson,
} from "@/lib/annotation-comments";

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
};

type Outgoing = {
  id: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  body: string;
  annotationId: string | null;
  importedMark?: ImportedCommentMark | null;
  threadId: string | null;
  mentions: string[];
  createdAt: string;
};

type Entry = {
  snapshot: CommentsSnapshot;
  started: boolean;
  sending: boolean;
  stop: (() => void) | null;
};

type Client = ReturnType<typeof createClient>;

const EMPTY: CommentsSnapshot = { status: "idle", comments: [], people: [], userId: null };
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
let client: Client | null = null;
const getClient = () => (client ??= createClient());

const outboxKey = (walkthroughId: string) => `walkthru:comment-outbox:${walkthroughId}`;

// Storage may be full or disabled. Keep unsent rows in memory in that case.
const unsavedOutboxes = new Map<string, Outgoing[]>();

function readOutbox(walkthroughId: string): Outgoing[] {
  try {
    const unsaved = unsavedOutboxes.get(walkthroughId);
    if (unsaved) return unsaved;
    const raw = window.localStorage.getItem(outboxKey(walkthroughId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as Outgoing[]) : [];
  } catch {
    return [];
  }
}

/** How many comments wait on this device to be posted (the sync status). */
export function pendingCommentCount(walkthroughId: string): number {
  return readOutbox(walkthroughId).length;
}

function writeOutbox(walkthroughId: string, list: Outgoing[]) {
  try {
    if (list.length) window.localStorage.setItem(outboxKey(walkthroughId), JSON.stringify(list));
    else window.localStorage.removeItem(outboxKey(walkthroughId));
  } catch {
    unsavedOutboxes.set(walkthroughId, list);
    return;
  }
  unsavedOutboxes.delete(walkthroughId);
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    entry = { snapshot: EMPTY, started: false, sending: false, stop: null };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function update(walkthroughId: string, change: (snapshot: CommentsSnapshot) => CommentsSnapshot) {
  const entry = entryFor(walkthroughId);
  entry.snapshot = change(entry.snapshot);
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

function applyComment(walkthroughId: string, comment: AnnotationComment) {
  update(walkthroughId, (s) => ({ ...s, comments: mergeComment(s.comments, comment) }));
}

function pendingComment(item: Outgoing, userId: string | null): AnnotationComment {
  return {
    id: item.id,
    walkthroughId: item.walkthroughId,
    threadId: item.threadId,
    annotationId: item.annotationId,
    importedMark: item.importedMark,
    floorId: item.floorId,
    pageIndex: item.pageIndex,
    authorId: userId,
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

/** A refusal from the database (no access, bad input), not a lost connection. */
function isRefusal(error: { code?: string } | null | undefined): boolean {
  return typeof error?.code === "string" && /^(42|22|23|P0)/.test(error.code);
}

async function sendOutbox(walkthroughId: string): Promise<string | null> {
  const entry = entryFor(walkthroughId);
  if (entry.sending) return null;
  entry.sending = true;
  let refused: string | null = null;
  try {
    let item: Outgoing | undefined;
    while ((item = readOutbox(walkthroughId)[0])) {
      const args = {
        p_walkthrough_id: item.walkthroughId,
        p_floor_id: item.floorId,
        p_page_index: item.pageIndex,
        p_body: item.body,
        p_mentions: item.mentions,
        p_id: item.id,
      };
      const { data, error } = item.importedMark && !item.threadId
        ? await getClient().rpc("add_imported_shape_comment", { ...args, p_imported_mark: item.importedMark })
        : await getClient().rpc("add_annotation_comment", { ...args, p_annotation_id: item.annotationId, p_thread_id: item.threadId });
      if (error && !isRefusal(error)) break; // Offline: try again when back online.
      const sentId = item.id;
      writeOutbox(walkthroughId, readOutbox(walkthroughId).filter((other) => other.id !== sentId));
      if (error) {
        refused = error.message || "Could not post the comment.";
        update(walkthroughId, (s) => ({ ...s, comments: s.comments.filter((c) => c.id !== sentId) }));
        continue;
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (row) applyComment(walkthroughId, mapCommentRow(row as Record<string, unknown>));
      if (item.mentions.length) {
        void notifyCommentMentionsAction({ walkthroughId, commentId: item.id }).catch(() => undefined);
      }
    }
  } finally {
    entry.sending = false;
  }
  return refused;
}

async function load(walkthroughId: string) {
  const supabase = getClient();
  update(walkthroughId, (s) => ({ ...s, status: s.status === "ready" ? "ready" : "loading" }));
  const [{ data: auth }, list, who] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("annotation_comments")
      .select(COMMENT_COLUMNS)
      .eq("walkthrough_id", walkthroughId)
      .order("created_at", { ascending: true })
      .limit(5000),
    supabase.rpc("annotation_comment_people", { p_walkthrough_id: walkthroughId }),
  ]);
  const userId = auth?.user?.id ?? null;
  if (list.error) {
    update(walkthroughId, (s) => ({ ...s, status: s.comments.length ? "ready" : "error", userId }));
    return;
  }
  const people = ((who.data as Array<Record<string, unknown>> | null) ?? []).map((row) => ({
    id: String(row.user_id),
    name: typeof row.name === "string" ? row.name : null,
    email: typeof row.email === "string" ? row.email : null,
  }));
  const loaded = (list.data as unknown as Array<Record<string, unknown>>).map(mapCommentRow);
  const waiting = readOutbox(walkthroughId)
    .filter((item) => !loaded.some((c) => c.id === item.id))
    .map((item) => pendingComment(item, userId));
  update(walkthroughId, (s) => ({
    status: "ready",
    // Live rows that came in while loading win over the loaded copy.
    comments: s.comments.filter((c) => !c.pending).reduce(mergeComment, [...loaded, ...waiting].reduce(mergeComment, [] as AnnotationComment[])),
    people,
    userId,
  }));
}

const HIDDEN_PAUSE_GRACE_MS = 15_000;

function subscribeLive(walkthroughId: string): () => void {
  const supabase = getClient();
  if (typeof supabase.channel !== "function") return () => undefined;
  const { dbSchema } = getPublicSupabaseEnv("Comments live updates");
  let activeChannel: ReturnType<typeof supabase.channel> | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let paused = false;
  let disposed = false;

  const detach = () => {
    if (!activeChannel) return;
    const ch = activeChannel;
    activeChannel = null;
    void supabase.removeChannel(ch);
  };

  const attach = () => {
    if (disposed || activeChannel) return;
    activeChannel = supabase
      .channel(`annotation-comments:${walkthroughId}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: dbSchema, table: "annotation_comments", filter: `walkthrough_id=eq.${walkthroughId}` },
        (payload: { new?: Record<string, unknown> }) => {
          const row = payload.new;
          if (!row?.id || row.walkthrough_id !== walkthroughId) return;
          applyComment(walkthroughId, mapCommentRow(row));
        },
      )
      .subscribe();
  };

  const onVisibilityChange = () => {
    if (disposed || typeof document === "undefined") return;
    if (document.visibilityState === "hidden") {
      if (!activeChannel || hideTimer !== null) return;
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
    if (!activeChannel) {
      const wasPaused = paused;
      paused = false;
      attach();
      if (wasPaused) void load(walkthroughId).catch(() => undefined);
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
  entry.stop = subscribeLive(walkthroughId);
  void load(walkthroughId)
    .then(() => sendOutbox(walkthroughId))
    .catch(() => update(walkthroughId, (s) => ({ ...s, status: s.comments.length ? "ready" : "error" })));
}

export function stopComments(walkthroughId: string) {
  const entry = entries.get(walkthroughId);
  if (!entry) return;
  entry.stop?.();
  entries.delete(walkthroughId);
  listeners.delete(walkthroughId);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) {
      if (!entry.started) continue;
      void sendOutbox(walkthroughId);
      void load(walkthroughId).catch(() => undefined);
    }
  });
}

/** Posts a comment or reply. Resolves with an error message, or null once it is posted or queued. */
export async function postComment(input: Omit<Outgoing, "id" | "createdAt">): Promise<string | null> {
  const item: Outgoing = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  writeOutbox(input.walkthroughId, [...readOutbox(input.walkthroughId), item]);
  applyComment(input.walkthroughId, pendingComment(item, entryFor(input.walkthroughId).snapshot.userId));
  return sendOutbox(input.walkthroughId);
}

async function callRow(walkthroughId: string, fn: string, args: Record<string, unknown>, fallback: string) {
  const { data, error } = await getClient().rpc(fn, args);
  if (error) return isRefusal(error) ? error.message || fallback : `${fallback} Check your connection.`;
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

export function getCommentsSnapshot(walkthroughId: string): CommentsSnapshot {
  return entryFor(walkthroughId).snapshot;
}

export function resetCommentsStore() {
  for (const entry of entries.values()) entry.stop?.();
  entries.clear();
  unsavedOutboxes.clear();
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
};
export function requestOpenComments(request: OpenCommentsRequest) {
  window.dispatchEvent(new CustomEvent<OpenCommentsRequest>(OPEN_COMMENTS_EVENT, { detail: request }));
}


export function requestImportedShapeComments(
  scope: ImportedPdfAnnotationEditScopeIdentity | null,
  annotation: { id: string; subtype: string },
) {
  const subtype = annotation.subtype.toLowerCase();
  if (!scope || (subtype !== "square" && subtype !== "circle")) return;
  if (isDeviceWalkthrough(scope.walkthroughId)) {
    askForAccount("comments");
    return;
  }
  const { walkthroughId, floorId, pageIndex, assetId, sourceAssetId } = scope;
  requestOpenComments({
    walkthroughId, floorId, pageIndex, annotationId: null,
    importedMark: { assetId, sourceAssetId, sourceId: annotation.id, subtype: subtype === "square" ? "Square" : "Circle" },
  });
}
