"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dropKeptWords, keepWords, keptWordsKey, readKeptWords } from "@/lib/kept-words";
import { createPortal } from "react-dom";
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
import { PanelRowsSkeleton } from "@/components/skeleton/skeleton";
import Icon from "@/vendor/survey-viewer/src/Icons";
import ListItemContextMenu from "@/vendor/survey-viewer/src/components/ListItemContextMenu";
import SectionIconButton from "@/vendor/survey-viewer/src/components/SectionIconButton";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import { PinKindGlyph } from "@/vendor/survey-viewer/src/components/pins/PinGlyphs";
import { useListGlide } from "@/vendor/survey-viewer/src/utils/listGlide.js";
import { listMenuPointFrom } from "@/vendor/survey-viewer/src/utils/listContextMenu";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import "@/vendor/survey-viewer/src/sidebar/CommentsPanel.css";
import "./survey-panels.css";
import { useSidePanelActionsHost } from "./side-panel-head";
import { setMarksHidden } from "./marks-hidden";
import type { SheetEntry } from "./floor-rail-model";
import { LoadFailed } from "./load-failed";
import { copyText } from "./make-share-link";
import { buildMarkupRows, importedMarkKind, markupIcon, type MarkupRow } from "./markups/markups-model";
import { useMarkupsSnapshot } from "./markups/markups-store";
import { usePhoneWidth } from "./use-phone-width";
import { commentFace } from "./comments/comment-face";
import { copyCommentLink, forgetCommentLink } from "./comments/comment-link";
import { placePageComment } from "./comments/page-comment-tool";
import { resolvedWords } from "./comments/page-pins";
import { setPagePins } from "./comments/page-pins-store";
import { isSameMark } from "./stroke-layer/stroke-layer-model";
import {
  OPEN_COMMENTS_EVENT,
  deleteComment,
  editComment,
  postComment,
  readCommentsAgain,
  setCommentResolved,
  useComments,
  type OpenCommentsRequest,
} from "./comments/comments-store";

type Draft = Omit<OpenCommentsRequest, "walkthroughId" | "commentId">;
type Submit = (body: string, mentions: string[]) => Promise<boolean>;

/**
 * A text box that offers people as you type "@" and grows with its words.
 * `inline` (a comment being edited) has no buttons of its own: the comment's
 * head carries Cancel and Save, so the words stay where they were.
 */
const CommentBox = forwardRef<
  { submit: () => void },
  {
    people: CommentPerson[];
    placeholder: string;
    initial?: string;
    initialMentions?: string[];
    submitLabel?: string;
    inline?: boolean;
    onSubmit: Submit;
    /** Where words not sent yet are kept. */
    keepKey: string;
    onCancel: () => void;
    onCanSubmit?: (can: boolean) => void;
    /** A new number: Comment was pressed for a box that is already open. */
    asked?: number;
  }
>(function CommentBox({ people, placeholder, initial = "", initialMentions = [], submitLabel, inline = false, keepKey, onSubmit, onCancel, onCanSubmit, asked }, ref) {
  // Words left here by a reload, Back, or a phone that ended the app.
  const [kept] = useState(() => readKeptWords(keepKey));
  const [text, setText] = useState(kept?.text ?? initial);
  const [picked, setPicked] = useState(() => people.filter((p) => (kept?.mentions ?? initialMentions).includes(p.id)));
  const [mention, setMention] = useState<ReturnType<typeof mentionQueryAt>>(null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const matches = mention ? matchPeople(people, mention.query) : [];
  const canSubmit = Boolean(text.trim()) && !busy;

  const readMention = (value: string, caret: number) => {
    setMention(mentionQueryAt(value, caret));
    setActive(0);
  };
  const pick = (person: CommentPerson) => {
    if (!mention) return;
    const next = insertMention(text, mention, person);
    setText(next.text);
    setPicked((current) => (current.some((p) => p.id === person.id) ? current : [...current, person]));
    setMention(null);
    requestAnimationFrame(() => {
      areaRef.current?.focus();
      areaRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    // The list of people can load after the words came back.
    const named = [...picked, ...people.filter((p) => kept?.mentions?.includes(p.id) && !picked.includes(p))];
    const ok = await onSubmit(body, mentionsInText(body, named));
    setBusy(false);
    if (!ok) return;
    dropKeptWords(keepKey);
    setText("");
    setPicked([]);
    setMention(null);
  };
  useImperativeHandle(ref, () => ({ submit: () => void submit() }));
  useEffect(() => onCanSubmit?.(canSubmit), [canSubmit, onCanSubmit]);
  useLayoutEffect(() => {
    const mentions = [...new Set([...picked.map((p) => p.id), ...(kept?.mentions ?? [])])];
    keepWords(keepKey, { text: text === initial ? "" : text, mentions });
  }, [initial, keepKey, kept, picked, text]);
  const cancel = () => {
    dropKeptWords(keepKey);
    onCancel();
  };

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [text]);
  useLayoutEffect(() => {
    const area = areaRef.current;
    area?.focus({ preventScroll: true });
    area?.setSelectionRange(area.value.length, area.value.length);
  }, [asked]);

  return (
    // Its buttons stay over the phone keyboard with it.
    <div className={`comments-box${inline ? " comments-box--inline" : ""}`} data-keyboard-reveal-target={inline ? undefined : ""}>
      <textarea
        ref={areaRef}
        value={text}
        rows={1}
        maxLength={COMMENT_MAX_CHARS}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => {
          setText(event.target.value);
          readMention(event.target.value, event.target.selectionStart);
        }}
        onClick={(event) => readMention(event.currentTarget.value, event.currentTarget.selectionStart)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (matches.length > 0) {
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? matches.length - 1 : 0;
            if (step) {
              event.preventDefault();
              setActive((index) => (index + step) % matches.length);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              pick(matches[active]!);
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setMention(null);
              return;
            }
          }
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            cancel();
          }
        }}
      />
      {matches.length > 0 ? (
        <div className="comments-mentions" role="listbox" aria-label="People on this walkthrough">
          {matches.map((person, index) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className={`comments-mentions__item${index === active ? " is-active" : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(person);
              }}
            >
              <span>{personLabel(person)}</span>
              {person.email ? <span className="comments-mentions__email">{person.email}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {inline ? null : (
        <div className="comments-box__actions">
          <button type="button" className="comments-text-btn" onClick={cancel}>
            Cancel
          </button>
          <button type="button" className="comments-text-btn comments-text-btn--primary" disabled={!canSubmit} onClick={() => void submit()}>
            {submitLabel}
          </button>
        </div>
      )}
    </div>
  );
});

function CommentItem({ comment, people, peopleById, mine, canWrite, onReply, onResolve }: {
  comment: AnnotationComment;
  people: CommentPerson[];
  peopleById: ReadonlyMap<string, CommentPerson>;
  mine: boolean;
  canWrite: boolean;
  onReply?: () => void;
  /** A thread's first comment also carries Resolve or Reopen. */
  onResolve?: () => void;
}) {
  const tip = useTooltip();
  const { confirm, dialog } = useConfirmDialog();
  const boxRef = useRef<{ submit: () => void }>(null);
  const [editing, setEditing] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null);
  if (comment.deletedAt) {
    return (
      <div className="comments-item comments-item--deleted" data-comment-id={comment.id}>
        <span>Comment deleted</span>
      </div>
    );
  }
  const { walkthroughId, id } = comment;
  const face = commentFace(comment.authorId, comment.authorId ? peopleById.get(comment.authorId) : null);
  const canChange = canWrite && !comment.pending;
  // Only its author edits a comment. The same box as on the page.
  const editKey = keptWordsKey(comment.authorId, walkthroughId, `edit-${id}`);
  const remove = async () => {
    const sure = await confirm({
      title: "Delete this comment?",
      message: comment.threadId ? "It is removed for everyone." : "It is removed for everyone. Replies stay.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!sure) return;
    const refused = await deleteComment(walkthroughId, id);
    if (refused) showToast(refused);
  };
  const copyLink = () => void copyCommentLink(walkthroughId, id);
  return (
    <div
      className={`comments-item${editing ? " is-editing" : ""}`}
      data-comment-id={id}
      data-held-menu=""
      onContextMenu={(event) => {
        const point = editing ? null : listMenuPointFrom(event);
        if (point) setMenuPoint(point);
      }}
    >
      {menuPoint ? (
        // The menu sits on the page's body, but React still sends its clicks
        // up here: they must not open the thread too.
        <span className="contents" onClick={(event) => event.stopPropagation()}>
          <ListItemContextMenu
            point={menuPoint}
            onClose={() => setMenuPoint(null)}
            items={[
              !comment.pending && { label: "Copy link", onClick: copyLink },
              {
                label: "Copy text",
                icon: "copy",
                onClick: () =>
                  void copyText(comment.body).then((ok) => {
                    if (ok) showToast("Comment copied", "success");
                  }),
              },
              canChange && onReply && { label: "Reply", icon: "comment", onClick: onReply },
              canChange && onResolve && { label: comment.resolvedAt ? "Reopen" : "Resolve", onClick: onResolve },
              canChange && mine && { label: "Edit", icon: "edit", onClick: () => setEditing(true) },
              canChange && { label: "Delete", danger: true, onClick: () => void remove() },
            ]}
          />
        </span>
      ) : null}
      {dialog}
      <div className="comments-item__head">
        <span className="comments-avatar" aria-hidden="true" style={{ background: face.fill, color: face.ink }}>
          {face.initials}
        </span>
        <span className="comments-item__author">
          {comment.authorId ? personLabel(peopleById.get(comment.authorId)) : "Former member"}
        </span>
        <span className="comments-item__time">
          {comment.pending ? "Waiting to send" : commentTimeLabel(comment.createdAt)}
          {comment.editedAt ? " · edited" : ""}
        </span>
        {editing ? (
          <span className="comments-item__tools">
            <button
              type="button"
              className="comments-text-btn"
              onClick={() => {
                dropKeptWords(editKey);
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button type="button" className="comments-text-btn comments-text-btn--primary" disabled={!canSave} onClick={() => boxRef.current?.submit()}>
              Save
            </button>
          </span>
        ) : comment.pending ? null : (
          <span className="comments-item__tools">
            <button type="button" className="comments-icon" aria-label="Copy link to comment" {...tip("Copy link")} onClick={copyLink}>
              <Glyph name="formatHyperlink" size={14} />
            </button>
            {canWrite && mine ? (
              <button type="button" className="comments-icon" aria-label="Edit comment" {...tip("Edit")} onClick={() => setEditing(true)}>
                <Glyph name="edit" size={14} />
              </button>
            ) : null}
            {/* The walkthrough's owner or a manager can delete anyone's comment.
                The database checks it, so an editor who can't is told so. */}
            {canWrite ? (
              <button type="button" className="comments-icon" aria-label="Delete comment" {...tip("Delete")} onClick={() => void remove()}>
                <Glyph name="trash" size={14} />
              </button>
            ) : null}
          </span>
        )}
      </div>
      {editing ? (
        <CommentBox
          ref={boxRef}
          inline
          people={people}
          placeholder="Edit comment"
          initial={comment.body}
          initialMentions={comment.mentions}
          keepKey={editKey}
          onCanSubmit={setCanSave}
          onCancel={() => setEditing(false)}
          onSubmit={async (body, mentions) => {
            const refused = await editComment(walkthroughId, id, body, mentions);
            if (refused) showToast(refused);
            else setEditing(false);
            return !refused;
          }}
        />
      ) : (
        <div className="comments-item__body">
          {commentPieces(comment.body, comment.mentions, peopleById).map((piece, index) => (
            <span key={index} className={piece.mention ? "comments-mention" : undefined}>
              {piece.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const Glyph = ({ name, size }: { name: string; size: number }) => (
  <Icon name={name} size={size} color="currentColor" className={undefined} style={undefined} />
);

const inThread = (thread: CommentThread, id: string | null) =>
  Boolean(id) && (thread.root.id === id || thread.replies.some((reply) => reply.id === id));

/** Survey's Comments panel (src/sidebar/CommentsPanel.jsx) and its own stylesheet over Walkthru's comments. */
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
  onLeaveForPage,
  onCount,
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
  /** The next press goes to the page: on a phone the panel steps aside. */
  onLeaveForPage?: () => void;
  /** How many threads are open, for the phone's Marks | Comments. */
  onCount?: (count: number) => void;
}) {
  const tip = useTooltip();
  const phone = usePhoneWidth();
  const headActionsHost = useSidePanelActionsHost();
  // A link to a comment (?comment=<id>, from an email or Copy link) opens this tab on it.
  const [linkedId] = useState(() => {
    if (typeof window === "undefined") return null;
    const id = new URL(window.location.href).searchParams.get("comment");
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  const { comments, people, status, userId } = useComments(walkthroughId, isActive || Boolean(linkedId));
  const markups = useMarkupsSnapshot(walkthroughId);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const sheetByKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  // A deleted page takes its comments with it, as in Survey; bringing the page
  // back brings them back.
  const threads = useMemo(
    () => groupThreads(comments).filter((thread) => sheetByKey.size === 0 || sheetByKey.has(`${thread.floorId}:${thread.pageIndex}`)),
    [comments, sheetByKey],
  );
  const lists = useMemo(() => splitResolvedThreads(threads), [threads]);
  useEffect(() => {
    onCount?.(lists.open.length);
  }, [lists.open.length, onCount]);
  const [view, setView] = useState<"open" | "resolved">("open");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // The thread last shown on the page stays marked.
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const [pendingRequest, setPendingRequest] = useState<OpenCommentsRequest | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = view === "resolved" ? lists.resolved : lists.open;
  useListGlide(
    listRef,
    `${shown.map((thread) => `${thread.id}:${thread.replies.length}`).join()} ${Boolean(draft)} ${replyingTo}`,
    `${walkthroughId} ${view}`,
  );
  const activeEntry = (activePageKey ? sheetByKey.get(activePageKey) : null) ?? entries[0] ?? null;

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

  const showInList = useCallback((thread: CommentThread, commentId: string) => {
    setDraft(null);
    setView(thread.root.resolvedAt ? "resolved" : "open");
    setActiveThreadId(thread.id);
    setHighlightId(commentId);
  }, []);

  const linkDone = useRef(false);
  useEffect(() => {
    if (!linkedId || linkDone.current || status !== "ready") return;
    const thread = threads.find((t) => inThread(t, linkedId));
    if (!thread) return;
    linkDone.current = true;
    forgetCommentLink();
    queueMicrotask(() => {
      onRequestShow();
      showInList(thread, linkedId);
    });
  }, [linkedId, onRequestShow, showInList, status, threads]);
  // A link to a comment that is gone says so, once the server's list has had
  // time to take the place of the copy kept here.
  useEffect(() => {
    if (!linkedId || status !== "ready" || sheetByKey.size === 0) return;
    const timer = window.setTimeout(() => {
      if (linkDone.current || !navigator.onLine) return;
      linkDone.current = true;
      forgetCommentLink();
      showToast("That comment isn’t in this document any more.", "info");
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [linkedId, sheetByKey, status, threads]);

  // A mark that already has a thread opens that thread (reply box ready)
  // instead of a second one; the request waits for the list.
  useEffect(() => {
    if (!pendingRequest || status === "loading" || status === "idle") return;
    queueMicrotask(() => {
      setPendingRequest(null);
      setAsked((count) => count + 1);
      const { annotationId, commentId, floorId, importedMark, pageIndex } = pendingRequest;
      setReplyingTo(null);
      if (commentId) {
        const thread = threads.find((t) => inThread(t, commentId));
        if (thread) showInList(thread, commentId);
        return;
      }
      const existing = threads.find((thread) => {
        if (thread.floorId !== floorId || thread.pageIndex !== pageIndex) return false;
        if (!importedMark) return Boolean(annotationId) && thread.annotationId === annotationId;
        const saved = thread.root.importedMark;
        return saved?.assetId === importedMark.assetId && saved.sourceAssetId === importedMark.sourceAssetId && saved.sourceId === importedMark.sourceId;
      });
      if (existing) {
        showInList(existing, existing.root.id);
        if (canWrite && !existing.root.resolvedAt) setReplyingTo(existing.id);
      } else if (canWrite) {
        setView("open");
        setDraft({ annotationId, importedMark, floorId, pageIndex });
      }
    });
  }, [canWrite, pendingRequest, showInList, status, threads]);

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
    const annotation = markups.annotationsByPage[pageKey]?.find((a) => isSameMark(a.id, annotationId));
    if (!annotation) return null;
    return (
      buildMarkupRows(
        { [pageKey]: [annotation] },
        { sheetNumbers: new Map([[pageKey, sheetByKey.get(pageKey)?.sheetNumber ?? 0]]), pageSizes: markups.pageSizes },
      )[0] ?? null
    );
  };
  /** What a thread hangs off: its words and the glyph of that kind of mark. */
  const targetOf = ({ annotationId, floorId, pageIndex, importedMark, pinned }: Draft & { pinned?: boolean }) => {
    const number = sheetByKey.get(`${floorId}:${pageIndex}`)?.sheetNumber;
    const page = number ? `page ${number}` : "page";
    if (importedMark) return { label: `${IMPORTED_COMMENT_KINDS[importedMark.subtype]} · ${page}`, icon: importedIcon(importedMark) };
    if (annotationId) {
      const row = markFor(annotationId, floorId, pageIndex);
      return row ? { label: `${row.kindLabel} · ${page}`, icon: markupIcon(row.kind) } : { label: `Removed mark · ${page}`, icon: "shapes" };
    }
    if (pinned) return { label: `Comment on ${page}`, icon: null };
    return { label: page.charAt(0).toUpperCase() + page.slice(1), icon: "pages" };
  };
  const showThread = (thread: CommentThread) => {
    setActiveThreadId(thread.id);
    // Asked for by name: its mark or its pin is never one you cannot see.
    if (thread.root.importedMark || thread.annotationId || thread.root.pin) setMarksHidden(false);
    if (thread.root.importedMark && onOpenImportedComment) {
      onOpenImportedComment({ floorId: thread.floorId, pageIndex: thread.pageIndex, importedMark: thread.root.importedMark });
      return;
    }
    const row = markFor(thread.annotationId, thread.floorId, thread.pageIndex);
    if (row && onOpenMarkup) onOpenMarkup(row);
    else onJump(thread.floorId, thread.pageIndex);
    if (thread.root.pin && !thread.root.resolvedAt) setPagePins({ openId: thread.id });
  };
  const post = async (input: Draft & { body: string; mentions: string[]; threadId: string | null }) => {
    const refused = await postComment({ walkthroughId, ...input });
    if (refused) showToast(refused);
    return !refused;
  };
  // Acts first, with an Undo on the toast.
  const setResolved = async (thread: CommentThread, resolved: boolean, quiet = false) => {
    const refused = await setCommentResolved(walkthroughId, thread.root.id, resolved);
    if (refused) {
      showToast(refused);
      return;
    }
    setReplyingTo((current) => (current === thread.id ? null : current));
    if (quiet) return;
    showToast(resolved ? "Thread resolved" : "Thread reopened", "success", {
      duration: 6000,
      action: { label: "Undo", id: `thread:${thread.id}`, onClick: () => void setResolved(thread, !resolved, true) },
    });
  };
  // The page takes the comment on a spot; where it can't, the words are
  // written here and belong to the page.
  const newPageComment = () => {
    if (placePageComment(walkthroughId)) {
      onLeaveForPage?.();
      return;
    }
    if (!activeEntry) return;
    setView("open");
    setHighlightId(null);
    setDraft({ annotationId: null, floorId: activeEntry.floorId, pageIndex: activeEntry.pageIndex });
  };

  const newButton = !canWrite || draft || !activeEntry ? null : headActionsHost && !phone ? (
    createPortal(<SectionIconButton action="add" icon={undefined} word={undefined} tooltip={undefined} label="Page comment" data-comment-new="" onClick={newPageComment} />, headActionsHost)
  ) : threads.length === 0 && status === "ready" ? null : (
    // The empty list has its own button for this, so a phone never shows two.
    <button type="button" className="comments-text-btn comments-new" data-comment-new="" onClick={newPageComment}>
      <Glyph name="plus" size={14} /> Page comment
    </button>
  );

  const threadRow = (thread: CommentThread) => {
    const { root } = thread;
    const pinned = Boolean(root.pin);
    const target = targetOf({ ...thread, importedMark: root.importedMark, pinned });
    const resolver = root.resolvedBy ? personLabel(peopleById.get(root.resolvedBy)) : "";
    const canReply = canWrite && !root.pending && !root.resolvedAt;
    const reply = canReply ? () => setReplyingTo(thread.id) : undefined;
    const item = (comment: AnnotationComment) => ({
      comment,
      people,
      peopleById,
      canWrite,
      mine: Boolean(userId) && comment.authorId === userId,
      onReply: reply,
    });
    return (
      <div
        key={thread.id}
        data-thread-id={thread.id}
        data-glide={thread.id}
        className={`comments-thread${inThread(thread, highlightId) ? " is-highlighted" : ""}${activeThreadId === thread.id ? " is-active" : ""}${root.resolvedAt ? " is-resolved" : ""}`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button, textarea, input, a, [role='listbox'], [role='alertdialog']")) return;
          if (String(window.getSelection?.() ?? "")) return;
          showThread(thread);
        }}
      >
        <button
          type="button"
          className="comments-thread__target comments-thread__target--link"
          {...tip(target.icon === "pages" ? `Go to ${target.label.toLowerCase()}` : "Show on the page")}
          onClick={() => showThread(thread)}
        >
          {target.icon ? <Glyph name={target.icon} size={13} /> : <PinKindGlyph kind="comment" size={13} />}
          <span>{target.label}</span>
        </button>
        {root.resolvedAt ? (
          <div className="comments-resolved-note">
            <Glyph name="check" size={12} />
            <span>{resolvedWords(root, userId, resolver)}</span>
          </div>
        ) : null}
        <CommentItem {...item(root)} onResolve={() => void setResolved(thread, !root.resolvedAt)} />
        {thread.replies.map((one) => (
          <div key={one.id} className="comments-reply">
            <CommentItem {...item(one)} />
          </div>
        ))}
        {canWrite && root.resolvedAt ? (
          <div className="comments-thread__actions">
            <button type="button" className="comments-text-btn comments-reply-btn" onClick={() => void setResolved(thread, false)}>
              Reopen
            </button>
          </div>
        ) : null}
        {canReply && replyingTo === thread.id ? (
          <div className="comments-reply">
            <CommentBox
              asked={asked}
              people={people}
              placeholder="Reply. Type @ to mention someone."
              submitLabel="Reply"
              keepKey={keptWordsKey(userId, walkthroughId, `reply-${thread.id}`)}
              onCancel={() => setReplyingTo(null)}
              onSubmit={async (body, mentions) => {
                const { annotationId, floorId, pageIndex } = thread;
                const ok = await post({ body, mentions, annotationId, floorId, pageIndex, threadId: thread.id });
                if (ok) setReplyingTo(null);
                return ok;
              }}
            />
          </div>
        ) : canReply ? (
          <div className="comments-thread__actions">
            <button type="button" className="comments-text-btn comments-reply-btn" onClick={reply}>
              Reply
            </button>
            <button type="button" className="comments-text-btn" data-comment-resolve="" onClick={() => void setResolved(thread, true)}>
              Resolve
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const draftTarget = draft ? targetOf(draft) : null;
  return (
    <div className="survey-panel contents">
      <div className="comments-panel app-scrollbar" data-testid="comments-panel" ref={listRef}>
        {newButton}
        {threads.length > 0 ? (
          <div className="comments-filter" data-glide="filter" role="group" aria-label="Show threads">
            {(
              [
                ["open", "Open", lists.open.length],
                ["resolved", "Resolved", lists.resolved.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={`comments-filter__btn${view === key ? " is-on" : ""}`}
                aria-pressed={view === key}
                data-comment-filter={key}
                onClick={() => {
                  setView(key);
                  setHighlightId(null);
                }}
              >
                {label} <span className="comments-filter__count">{count}</span>
              </button>
            ))}
          </div>
        ) : null}
        {draft && draftTarget ? (
          <div className="comments-thread comments-thread--draft" data-glide="draft">
            <div className="comments-thread__target">
              <Glyph name={draftTarget.icon ?? "pages"} size={13} />
              <span>{draftTarget.label}</span>
            </div>
            <CommentBox
              key={JSON.stringify(draft)}
              asked={asked}
              people={people}
              placeholder="Add a comment. Type @ to mention someone."
              submitLabel="Post"
              keepKey={keptWordsKey(userId, walkthroughId, `panel-${JSON.stringify(draft)}`)}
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
          <PanelRowsSkeleton label="Loading comments…" />
        ) : status === "error" && threads.length === 0 ? (
          <LoadFailed
            words={navigator.onLine === false ? "Could not load comments. They show again when you are back online." : "Could not load comments."}
            onRetry={() => readCommentsAgain(walkthroughId)}
          />
        ) : threads.length === 0 && !draft ? (
          <div className="comments-empty">
            No comments yet.{canWrite ? " Pick a mark and press Comment." : ""}
            {canWrite && activeEntry ? (
              <button type="button" className="hub-btn panel-empty__btn dialog-touch-pad" data-comment-new="" onClick={newPageComment}>
                Comment on this page
              </button>
            ) : null}
          </div>
        ) : shown.length === 0 && !draft ? (
          <div className="comments-empty">
            {view === "resolved" ? "No resolved threads." : "No open threads. Resolved ones are under Resolved."}
          </div>
        ) : null}
        {shown.map(threadRow)}
      </div>
    </div>
  );
}

function importedIcon(mark: ImportedCommentMark): string {
  const kind = importedMarkKind(mark.subtype);
  return kind ? markupIcon(kind) : "shapes";
}
