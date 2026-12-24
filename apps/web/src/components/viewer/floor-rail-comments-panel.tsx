"use client";

import { TOAST_DURATION_MS } from "@/lib/motion";
import { useExitCopyRef } from "@/lib/exit-copy";
import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  COMMENT_MAX_CHARS,
  commentPieces,
  commentTimeLabel,
  groupThreads,
  insertMention,
  matchPeople,
  mentionQueryAt,
  mentionsInText,
  personLabel,
  splitResolvedThreads,
  type AnnotationComment,
  type CommentPerson,
  type CommentThread,
  type ImportedCommentMark,
  type ImportedCommentTarget,
  IMPORTED_COMMENT_KINDS,
} from "@/lib/annotation-comments";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { SIDE_HEAD_BUTTON, SidePanelActions } from "./side-panel-head";
import { RailIcon } from "./floor-rail-icons";
import type { SheetEntry } from "./floor-rail-model";
import { buildMarkupRows, type MarkupRow } from "./markups/markups-model";
import { useMarkupsSnapshot } from "./markups/markups-store";
import {
  OPEN_COMMENTS_EVENT,
  deleteComment,
  editComment,
  postComment,
  setCommentResolved,
  useComments,
  type OpenCommentsRequest,
} from "./comments/comments-store";
import { PanelRowsSkeleton } from "@/components/skeleton/skeleton";

type Draft = Omit<OpenCommentsRequest, "walkthroughId">;

function CommentBox({
  people,
  placeholder,
  initial = "",
  initialMentions = [],
  submitLabel,
  autoFocus = false,
  onSubmit,
  onCancel,
}: {
  people: CommentPerson[];
  placeholder: string;
  initial?: string;
  initialMentions?: string[];
  submitLabel: string;
  autoFocus?: boolean;
  onSubmit: (body: string, mentions: string[]) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [picked, setPicked] = useState<CommentPerson[]>(() => people.filter((p) => initialMentions.includes(p.id)));
  const [caret, setCaret] = useState(initial.length);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const mention = mentionQueryAt(text, caret);
  const matches = mention ? matchPeople(people, mention.query, picked.map((p) => p.id)) : [];
  // The @-mention list drops in and out as a menu does (lib/exit-copy.ts).
  const mentionExitRef = useExitCopyRef<HTMLDivElement>("menu");
  const trimmed = text.trim();

  const pick = (person: CommentPerson) => {
    if (!mention) return;
    const next = insertMention(text, mention, person);
    setText(next.text);
    setPicked((current) => [...current, person]);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  const submit = async () => {
    if (!trimmed || busy || trimmed.length > COMMENT_MAX_CHARS) return;
    setBusy(true);
    const ok = await onSubmit(trimmed, mentionsInText(trimmed, picked));
    setBusy(false);
    if (ok) {
      setText("");
      setPicked([]);
    }
  };

  return (
    <div className="relative mt-2">
      <textarea
        ref={ref}
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={2}
        maxLength={COMMENT_MAX_CHARS}
        onChange={(event) => {
          setText(event.target.value);
          setCaret(event.target.selectionStart ?? event.target.value.length);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit();
          if (event.key === "Escape") onCancel?.();
        }}
        className={`w-full resize-y rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-[6px] text-[13px] text-[var(--text-primary)] outline-none ${FIELD_FOCUS}`}
      />
      {matches.length > 0 ? (
        <div ref={mentionExitRef} role="listbox" aria-label="People on this walkthrough" data-popover="" className="absolute left-0 right-0 z-10 rounded-[var(--radius-md)] border border-[var(--float-hairline)] bg-[var(--bg-elev-1)] py-1 shadow-[var(--shadow-popover)]">
          {matches.map((person) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(person)}
              className="menu-row flex w-full flex-col items-start py-1.5 text-left hover:bg-[var(--bg-elev-2)]"
            >
              <span className="text-[var(--text-primary)]">{personLabel(person)}</span>
              {person.email ? <span className="text-[11px] text-[var(--text-muted)]">{person.email}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-1 flex justify-end gap-1">
        {onCancel ? (
          <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]">
            Cancel
          </button>
        ) : null}
        <button
          type="button"
          disabled={!trimmed || busy}
          onClick={() => void submit()}
          className="rounded-md px-2 py-1 text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-50"
          style={{ background: "var(--accent)" }}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  peopleById,
  people,
  mine,
  canWrite,
  canManage,
  onError,
}: {
  comment: AnnotationComment;
  peopleById: ReadonlyMap<string, CommentPerson>;
  people: CommentPerson[];
  mine: boolean;
  canWrite: boolean;
  canManage: boolean;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const author = comment.authorId ? peopleById.get(comment.authorId) : null;
  if (comment.deletedAt) {
    return (
      <div data-comment-id={comment.id} className="py-1 text-[12px] italic text-[var(--text-muted)]">
        Comment deleted
      </div>
    );
  }
  return (
    <div data-comment-id={comment.id} className="group py-1">
      {confirmDialog}
      <div className="flex items-center gap-1 text-[12px]">
        <span className="font-medium text-[var(--text-primary)]">{mine ? "You" : personLabel(author)}</span>
        <span className="text-[var(--text-muted)]">
          {comment.pending ? "Waiting to send" : commentTimeLabel(comment.createdAt)}
          {comment.editedAt ? " · edited" : ""}
        </span>
        {!comment.pending && canWrite && (mine || canManage) && !editing ? (
          <span className="ml-auto flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
            {mine ? (
              <button type="button" aria-label="Edit comment" title="Edit" onClick={() => setEditing(true)} className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-elev-2)]">
                <RailIcon name="edit" size={12} color="var(--text-muted)" />
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Delete comment"
              title="Delete"
              onClick={async () => {
                const ok = await confirm({
                  title: "Delete this comment?",
                  message: "It is removed for everyone. Replies stay.",
                  confirmLabel: "Delete",
                  danger: true,
                });
                if (!ok) return;
                const error = await deleteComment(comment.walkthroughId, comment.id);
                if (error) onError(error);
              }}
              className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-elev-2)]"
            >
              <RailIcon name="trash" size={12} color="var(--text-muted)" />
            </button>
          </span>
        ) : null}
      </div>
      {editing ? (
        <CommentBox
          people={people}
          placeholder="Edit comment"
          initial={comment.body}
          initialMentions={comment.mentions}
          submitLabel="Save"
          autoFocus
          onCancel={() => setEditing(false)}
          onSubmit={async (body, mentions) => {
            const error = await editComment(comment.walkthroughId, comment.id, body, mentions);
            if (error) {
              onError(error);
              return false;
            }
            setEditing(false);
            return true;
          }}
        />
      ) : (
        <p className="m-0 whitespace-pre-wrap break-words text-[13px] text-[var(--text-primary)]">
          {commentPieces(comment.body, comment.mentions, peopleById).map((piece, index) =>
            piece.mention ? (
              <span key={index} className="font-medium text-[var(--accent)]">
                {piece.text}
              </span>
            ) : (
              <span key={index}>{piece.text}</span>
            ),
          )}
        </p>
      )}
    </div>
  );
}

export function CommentsPanel({
  walkthroughId,
  entries,
  activePageKey,
  canWrite,
  isActive,
  onOpenMarkup,
  onOpenImportedComment,
  onJump,
  onRequestShow,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  activePageKey: string | null;
  canWrite: boolean;
  isActive: boolean;
  onOpenMarkup?: (row: MarkupRow) => void;
  onOpenImportedComment?: (target: ImportedCommentTarget) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  /** Opens the rail on this tab (a request from the mark menu). */
  onRequestShow: () => void;
}) {
  // A link from a mention email (?comment=<id>) opens this tab on that comment.
  const [linkedId] = useState(() => {
    if (typeof window === "undefined") return null;
    const id = new URL(window.location.href).searchParams.get("comment");
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  const { comments, people, status, userId } = useComments(walkthroughId, isActive || Boolean(linkedId));
  const markups = useMarkupsSnapshot(walkthroughId);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const threads = useMemo(() => groupThreads(comments), [comments]);
  const lists = useMemo(() => splitResolvedThreads(threads), [threads]);
  const [view, setView] = useState<"open" | "resolved">("open");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<OpenCommentsRequest | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = view === "resolved" ? lists.resolved : lists.open;
  const sheetByKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const activeEntry = activePageKey ? sheetByKey.get(activePageKey) ?? null : null;
  // The walkthrough's owner or a manager can delete anyone's comment; the
  // database checks it, so offering it to every editor only costs a refusal.
  const canManage = canWrite;

  useEffect(() => {
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<OpenCommentsRequest>).detail;
      if (!detail || detail.walkthroughId !== walkthroughId) return;
      onRequestShow();
      setPendingRequest(detail);
    };
    window.addEventListener(OPEN_COMMENTS_EVENT, onRequest);
    return () => window.removeEventListener(OPEN_COMMENTS_EVENT, onRequest);
  }, [onRequestShow, walkthroughId]);

  const linkDone = useRef(false);
  useEffect(() => {
    if (!linkedId || linkDone.current || status !== "ready") return;
    const thread = threads.find((t) => t.root.id === linkedId || t.replies.some((r) => r.id === linkedId));
    if (!thread) return;
    linkDone.current = true;
    queueMicrotask(() => {
      onRequestShow();
      setView(thread.root.resolvedAt ? "resolved" : "open");
      setHighlightId(linkedId);
    });
  }, [linkedId, onRequestShow, status, threads]);

  // A mark that already has a thread opens that thread (reply box ready)
  // instead of a second one, as in Survey; the request waits for the list.
  useEffect(() => {
    if (!pendingRequest || status === "loading" || status === "idle") return;
    queueMicrotask(() => {
      setPendingRequest(null);
      const existing = threads.find((thread) => {
        if (thread.floorId !== pendingRequest.floorId || thread.pageIndex !== pendingRequest.pageIndex) return false;
        const mark = pendingRequest.importedMark;
        if (!mark) return Boolean(pendingRequest.annotationId) && thread.annotationId === pendingRequest.annotationId;
        const saved = thread.root.importedMark;
        return saved?.assetId === mark.assetId && saved.sourceAssetId === mark.sourceAssetId && saved.sourceId === mark.sourceId;
      });
      setReplyingTo(null);
      if (existing) {
        setDraft(null);
        setView(existing.root.resolvedAt ? "resolved" : "open");
        if (canWrite && !existing.root.resolvedAt) setReplyingTo(existing.id);
        setHighlightId(existing.root.id);
      } else if (canWrite) {
        setView("open");
        setDraft({
          annotationId: pendingRequest.annotationId,
          importedMark: pendingRequest.importedMark,
          floorId: pendingRequest.floorId,
          pageIndex: pendingRequest.pageIndex,
        });
      }
    });
  }, [canWrite, pendingRequest, status, threads]);

  useEffect(() => {
    if (!highlightId || !isActive) return;
    const el = listRef.current?.querySelector(`[data-comment-id="${highlightId}"]`);
    el?.scrollIntoView?.({ block: "center" });
    const timer = window.setTimeout(() => setHighlightId(null), 2400);
    return () => window.clearTimeout(timer);
  }, [highlightId, isActive]);

  const markFor = (annotationId: string | null, floorId: string, pageIndex: number) => {
    if (!annotationId) return null;
    const pageKey = `${floorId}:${pageIndex}`;
    const annotation = markups.annotationsByPage[pageKey]?.find((a) => a.id === annotationId);
    if (!annotation) return null;
    const sheet = sheetByKey.get(pageKey);
    return (
      buildMarkupRows(
        { [pageKey]: [annotation] },
        { sheetNumbers: new Map([[pageKey, sheet?.sheetNumber ?? 0]]), pageSizes: markups.pageSizes },
      )[0] ?? null
    );
  };
  const targetLabel = (annotationId: string | null, floorId: string, pageIndex: number, importedMark?: ImportedCommentMark | null) => {
    const sheet = sheetByKey.get(`${floorId}:${pageIndex}`);
    if (importedMark) {
      const kind = IMPORTED_COMMENT_KINDS[importedMark.subtype];
      return sheet ? `${kind} · page ${sheet.sheetNumber}` : `${kind} · deleted page`;
    }
    const where = sheet ? `Page ${sheet.sheetNumber}` : "A deleted page";
    if (!annotationId) return where;
    const row = markFor(annotationId, floorId, pageIndex);
    return row ? `${row.kindLabel} · ${where}` : `Removed annotation · ${where}`;
  };
  const goTo = (thread: CommentThread) => {
    if (thread.root.importedMark && onOpenImportedComment) {
      onOpenImportedComment({ floorId: thread.floorId, pageIndex: thread.pageIndex, importedMark: thread.root.importedMark });
      return;
    }
    const row = markFor(thread.annotationId, thread.floorId, thread.pageIndex);
    if (row && onOpenMarkup) onOpenMarkup(row);
    else onJump(thread.floorId, thread.pageIndex);
  };
  const report = (message: string) => {
    setError(message);
    // An error stays the shared error time (lib/motion.ts TOAST_DURATION_MS).
    window.setTimeout(() => setError((current) => (current === message ? null : current)), TOAST_DURATION_MS.error);
  };
  const post = async (input: Draft & { body: string; mentions: string[]; threadId: string | null }) => {
    const refused = await postComment({ walkthroughId, ...input });
    if (refused) {
      report(refused);
      return false;
    }
    return true;
  };

  return (
    <div data-testid="comments-panel" className="flex h-full flex-col bg-[var(--bg-chrome)]" style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}>
      {canWrite && !draft && activeEntry ? (
        <SidePanelActions>
          <button
            type="button"
            data-comment-new
            onClick={() => {
              setView("open");
              setDraft({ annotationId: null, floorId: activeEntry.floorId, pageIndex: activeEntry.pageIndex });
            }}
            className={SIDE_HEAD_BUTTON}
          >
            <RailIcon name="plus" size={12} color="currentColor" />
            Comment on page {activeEntry.sheetNumber}
          </button>
        </SidePanelActions>
      ) : null}

      {threads.length > 0 ? (
        <div role="group" aria-label="Show threads" className="flex gap-1 px-3 pt-2">
          {(
            [
              ["open", "Open", lists.open.length],
              ["resolved", "Resolved", lists.resolved.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              data-comment-filter={key}
              onClick={() => setView(key)}
              className="rounded-md px-2 py-1 text-[12px]"
              style={{
                background: view === key ? "var(--bg-elev-2)" : "transparent",
                color: view === key ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {label} <span className="text-[var(--text-muted)]">{count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="mx-3 mt-2 rounded-md bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)]">
          {error}
        </div>
      ) : null}

      <div ref={listRef} className="flex-1 overflow-y-auto p-3 app-scrollbar">
        {draft ? (
          <div className="mb-3 rounded-md border border-[var(--accent)] p-2">
            <div className="text-[12px] text-[var(--text-muted)]">{targetLabel(draft.annotationId, draft.floorId, draft.pageIndex, draft.importedMark)}</div>
            <CommentBox
              key={JSON.stringify(draft)}
              people={people}
              placeholder="Add a comment. Type @ to mention someone."
              submitLabel="Post"
              autoFocus
              onCancel={() => setDraft(null)}
              onSubmit={async (body, mentions) => {
                const ok = await post({ body, mentions, ...draft, threadId: null });
                if (ok) setDraft(null);
                return ok;
              }}
            />
          </div>
        ) : null}

        {status === "loading" && threads.length === 0 ? (
          // Survey's still panel rows while the first threads load (KAL-850).
          <PanelRowsSkeleton label="Loading comments…" />
        ) : status === "error" && threads.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">Could not load comments. They show again when you are back online.</p>
        ) : shown.length === 0 && !draft ? (
          <p className="px-2 py-8 text-center text-[13px] leading-[1.4] text-[var(--text-muted)]">
            {view === "resolved"
              ? "No resolved threads."
              : !canWrite
                ? "No comments yet."
                : "No comments yet. Pick a mark and press Comment, or comment on this page."}
          </p>
        ) : null}

        {shown.map((thread) => (
          <div
            key={thread.id}
            data-thread-id={thread.id}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("button, textarea, input, a, [role='listbox']")) return;
              goTo(thread);
            }}
            className="mb-2 cursor-pointer rounded-md border p-2 transition-colors"
            style={{
              borderColor:
                highlightId && (thread.root.id === highlightId || thread.replies.some((r) => r.id === highlightId))
                  ? "var(--accent)"
                  : "var(--border-1)",
            }}
          >
            <div className="mb-1 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
              <span className="truncate">{targetLabel(thread.annotationId, thread.floorId, thread.pageIndex, thread.root.importedMark)}</span>
              {thread.root.resolvedAt ? <span className="ml-auto">Resolved</span> : null}
            </div>
            <CommentItem
              comment={thread.root}
              peopleById={peopleById}
              people={people}
              mine={Boolean(userId) && thread.root.authorId === userId}
              canWrite={canWrite}
              canManage={canManage}
              onError={report}
            />
            {thread.replies.length > 0 ? (
              <div className="ml-3 border-l border-[var(--border-1)] pl-2">
                {thread.replies.map((reply) => (
                  <CommentItem
                    key={reply.id}
                    comment={reply}
                    peopleById={peopleById}
                    people={people}
                    mine={Boolean(userId) && reply.authorId === userId}
                    canWrite={canWrite}
                    canManage={canManage}
                    onError={report}
                  />
                ))}
              </div>
            ) : null}
            {canWrite && !thread.root.pending ? (
              replyingTo === thread.id && !thread.root.resolvedAt ? (
                <CommentBox
                  people={people}
                  placeholder="Reply. Type @ to mention someone."
                  submitLabel="Reply"
                  autoFocus
                  onCancel={() => setReplyingTo(null)}
                  onSubmit={(body, mentions) =>
                    post({
                      body,
                      mentions,
                      annotationId: thread.annotationId,
                      floorId: thread.floorId,
                      pageIndex: thread.pageIndex,
                      threadId: thread.id,
                    })
                  }
                />
              ) : (
                <div className="mt-1 flex gap-1">
                  {!thread.root.resolvedAt ? (
                    <button type="button" onClick={() => setReplyingTo(thread.id)} className="rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]">
                      Reply
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-comment-resolve
                    onClick={async () => {
                      const resolved = !thread.root.resolvedAt;
                      const failed = await setCommentResolved(walkthroughId, thread.root.id, resolved);
                      if (failed) report(failed);
                      else if (replyingTo === thread.id) setReplyingTo(null);
                    }}
                    className="rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
                  >
                    {thread.root.resolvedAt ? "Reopen" : "Resolve"}
                  </button>
                </div>
              )
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
