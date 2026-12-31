"use client";

// A comment on a spot on the page, as Survey's PagePinsLayer and PagePinsHost
// (Nightly "comment-pins") draw it: a 26 px pin with its writer's face, a
// small box beside a new one, and a card beside one that is pressed. The pins
// are drawn into Walkthru's own page boxes, so they turn and scroll with the
// page and keep their size at every zoom.

import { swallowNextClick } from "@/components/phone-sheet/sheet-motion";
import { keyboardClockValue } from "@/vendor/survey-viewer/src/mobile/keyboardViewport";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { dropKeptWords, keepWords, keptWordsKey, readKeptWords, type WordsPlace } from "@/lib/kept-words";
import { createPortal } from "react-dom";
import { useConfirmDialog } from "@/components/confirm-dialog";
import {
  COMMENT_MAX_CHARS,
  commentPieces,
  commentTimeLabel,
  insertMention,
  matchPeople,
  mentionQueryAt,
  mentionsInText,
  personLabel,
  type AnnotationComment,
  type CommentPerson,
} from "@/lib/annotation-comments";
import { PinSendGlyph } from "@/vendor/survey-viewer/src/components/pins/PinGlyphs";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import { PIN_BODY, PIN_FACE, PIN_NO_AUTHOR, PIN_SIZE, placePinCard } from "@/vendor/survey-viewer/src/utils/pagePins";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { useExitCopyRef } from "@/lib/exit-copy";
import { standingParts } from "@/lib/standing-parts";
import { usePhoneBackLayer } from "@/lib/back-layer";
import { endUnlessPinch } from "@/lib/end-unless-pinch";
import { followFrames, onCameraMove } from "@/lib/follow-frames";
import { keepScreenSize } from "@/lib/keep-screen-size";
import { clientPointToLocalFraction, viewRotationOf } from "../page-view-rotation";
import { pageRotation, parsePageKey, pinScreenStyle, toCanonical } from "../pin-layer/pin-coords";
import { PortalToPageWrapper } from "../pin-layer/page-wrapper-portal";
import type { ToolId } from "../viewer-toolbar";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { PAGE_COMMENT_CHORD, eventChord } from "../shortcut-remap";
import { commentFace } from "./comment-face";
import MenuRows from "@/vendor/survey-viewer/src/components/MenuRows";
import { copyCommentLink } from "./comment-link";
import {
  deleteComment,
  editComment,
  moveCommentPin,
  postComment,
  requestOpenComments,
  setCommentResolved,
  useComments,
} from "./comments-store";
import {
  ARM_PAGE_COMMENT_EVENT,
  getPagePins,
  putPageCommentDown,
  requestPageComment,
  setPagePins,
  usePagePins,
} from "./page-pins-store";
import "./page-pins.css";

const DRAG_SLOP = 4;
const TAP_SLOP = 8;
// Tools that leave a pin its own press. Any other draws on the page: its press
// goes through the pin, and the pin lies under its ink.
const takesPress = (tool: ToolId) => tool === "pan" || tool === "select";

type Face = { authorId: string | null; people: readonly CommentPerson[]; size?: number };
export function PinFace({ authorId, people, size = PIN_FACE }: Face) {
  const face = commentFace(authorId, people.find((person) => person.id === authorId));
  return (
    <span
      aria-hidden="true"
      className="pin-face"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55), background: face.fill ?? PIN_NO_AUTHOR, color: face.ink ?? "#1c1f26" }}
    >
      {face.initials}
    </span>
  );
}

/** Where a client point falls on this page, kept inside it. */
function pointOnPage(page: HTMLElement, clientX: number, clientY: number) {
  const rect = page.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const local = clientPointToLocalFraction(rect, clientX, clientY, viewRotationOf(page));
  const spot = toCanonical({
    pageIndex: 0,
    pxX: local.u,
    pxY: local.v,
    pageRect: { width: 1, height: 1 },
    rotation: pageRotation(page),
  });
  return { x: spot.xPct, y: spot.yPct };
}

type PinView = { id: string | null; x: number; y: number; authorId: string | null };

function Pin({ pin, people, open, faded, canMove, passThrough, onPress }: {
  pin: PinView;
  people: readonly CommentPerson[];
  open: boolean;
  faded: boolean;
  canMove: boolean;
  passThrough: boolean;
  onPress: (event: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  // The turn is on the page box the pin was drawn into.
  const [turn, setTurn] = useState<{ page: ReturnType<typeof pageRotation>; view: number }>({ page: 0, view: 0 });
  useLayoutEffect(() => {
    const page = ref.current?.closest<HTMLElement>("[data-page-key]");
    if (!page) return;
    const read = () => {
      const next = { page: pageRotation(page), view: viewRotationOf(page) };
      setTurn((now) => (now.page === next.page && now.view === next.view ? now : next));
    };
    read();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(read);
    observer.observe(page, { attributes: true, attributeFilter: ["data-page-rotation", "data-view-rotation"] });
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => keepScreenSize(ref.current), []);
  const style: CSSProperties = {
    ...pinScreenStyle({ xPct: pin.x, yPct: pin.y }, turn.page),
    width: PIN_SIZE,
    height: PIN_SIZE,
    background: PIN_BODY,
    // Its square corner sits on the spot, upright and 26 px at every zoom.
    transform: `translateY(-100%) rotate(${-turn.view}deg) scale(calc(1 / var(--page-box-scale, 1)))`,
    opacity: faded ? 0.5 : 1,
    cursor: canMove ? "grab" : "pointer",
    pointerEvents: passThrough ? "none" : "auto",
    zIndex: passThrough ? 49 : open ? 111 : 110,
  };
  return (
    <button
      ref={ref}
      type="button"
      className="page-pin"
      data-page-pin-anchor={pin.id ?? "draft"}
      data-no-pan={passThrough ? undefined : ""}
      data-pan-interactive={passThrough ? undefined : "true"}
      aria-label="Page comment"
      data-tip=""
      aria-expanded={open}
      onPointerDown={passThrough ? undefined : onPress}
      onClick={(event) => {
        event.stopPropagation();
        // A press is handled as it lifts; this is Enter or Space on the pin.
        if (event.detail === 0 && pin.id) setPagePins({ openId: open ? null : pin.id, draft: null });
      }}
      style={style}
    >
      <PinFace authorId={pin.authorId} people={people} />
    </button>
  );
}

const visibleRects = (selector: string) =>
  standingParts(selector).map((element) => element.getBoundingClientRect()).filter(
    (rect) => rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < window.innerWidth,
  );

/** Where the room for a card ends: the phone's dock or the keyboard, else the window (Survey's roomBottom). */
function roomBottom() {
  // The card rides on the keyboard's edge; low on the page it sat under the keys (KAL-1018).
  const keys = window.innerHeight - (keyboardClockValue(performance.now()) ?? 0);
  return Math.min(keys, ...visibleRects(".phone-viewer-dock").map((rect) => rect.top));
}

/** Beside the pin (right, else left), top-aligned; on a narrow screen, under it. */
function useBesidePin(anchor: string, width: number) {
  const [place, setPlace] = useState<{ left: number; top: number; width: number } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  // The card fades out as every pop-up does; it used to vanish in one frame (KAL-1018).
  const setCard = useExitCopyRef("menu", cardRef);
  useLayoutEffect(() => {
    const beside = () => {
      const [pin] = standingParts(`[data-page-pin-anchor="${anchor}"]`);
      if (pin) {
        const [view] = visibleRects('[data-testid="viewer-viewport"]');
        const next = placePinCard({
          anchor: pin.getBoundingClientRect(),
          width,
          height: cardRef.current?.offsetHeight || 160,
          leftEdge: Math.max(view?.left ?? 0, ...visibleRects('[data-pinned-dock-shell="left"]').map((rect) => rect.right)),
          rightEdge: Math.min(view?.right ?? window.innerWidth, ...visibleRects('[data-pinned-dock-shell="right"]').map((rect) => rect.left)),
          viewportHeight: roomBottom(),
        });
        // Before this frame is drawn: by way of React the card came a frame late.
        const card = cardRef.current;
        if (card) {
          card.style.left = `${next.left}px`;
          card.style.top = `${next.top}px`;
          card.style.width = `${next.width}px`;
        }
        setPlace((now) => (now && now.left === next.left && now.top === next.top && now.width === next.width ? now : next));
      }
    };
    beside();
    const follower = followFrames(beside);
    const pin = document.querySelector(`[data-page-pin-anchor="${anchor}"]`);
    const stopCamera = pin ? onCameraMove(pin, follower.wake) : () => {};
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follower.wake);
    if (cardRef.current) size?.observe(cardRef.current);
    return () => {
      stopCamera();
      size?.disconnect();
      follower.stop();
    };
  }, [anchor, width]);
  const style: CSSProperties = { left: place?.left ?? -9999, top: place?.top ?? -9999, width: place?.width ?? width };
  return { cardRef, setCard, style };
}

type BoxHandle = { submit: () => void; focus: () => void; startMention: () => void };

/** A box that offers people after "@" and grows with its words. */
function PinTextBox({ people, placeholder, initial = "", initialMentions = [], enterSaves = false, autoFocus = false, minHeight = 36, handle, keepKey = null, keepPlace, onSubmit, onText }: {
  people: CommentPerson[];
  placeholder: string;
  initial?: string;
  initialMentions?: string[];
  enterSaves?: boolean;
  autoFocus?: boolean;
  minHeight?: number;
  handle?: RefObject<BoxHandle | null>;
  /** Where words not sent yet are kept, and the spot they belong to. */
  keepKey?: string | null;
  keepPlace?: WordsPlace;
  onSubmit: (body: string, mentions: string[]) => Promise<boolean>;
  onText?: (text: string) => void;
}) {
  // Words left here by a reload, Back, or a phone that ended the app.
  const [kept] = useState(() => readKeptWords(keepKey));
  const [text, setText] = useState(kept?.text ?? initial);
  const [picked, setPicked] = useState(() => people.filter((person) => (kept?.mentions ?? initialMentions).includes(person.id)));
  const [mention, setMention] = useState<ReturnType<typeof mentionQueryAt>>(null);
  const [active, setActive] = useState(0);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const matches = mention ? matchPeople(people, mention.query) : [];

  const change = (value: string, caret: number) => {
    setText(value);
    onText?.(value);
    setMention(mentionQueryAt(value, caret));
    setActive(0);
  };
  // The list of people can load after the words came back.
  const mentioned = () => [...picked, ...people.filter((person) => kept?.mentions?.includes(person.id) && !picked.includes(person))];
  useLayoutEffect(() => {
    if (!keepKey) return;
    const mentions = [...new Set([...picked.map((person) => person.id), ...(kept?.mentions ?? [])])];
    keepWords(keepKey, { text: text === initial ? "" : text, mentions, place: keepPlace });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the spot is compared by its parts
  }, [initial, keepKey, kept, picked, text, keepPlace?.floorId, keepPlace?.pageIndex, keepPlace?.x, keepPlace?.y]);
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.max(minHeight, area.scrollHeight)}px`;
  }, [minHeight, text]);
  useLayoutEffect(() => {
    if (!autoFocus) return;
    const area = areaRef.current;
    area?.focus({ preventScroll: true });
    area?.setSelectionRange(area.value.length, area.value.length);
  }, [autoFocus]);

  const caretTo = (at: number) =>
    requestAnimationFrame(() => {
      areaRef.current?.focus({ preventScroll: true });
      areaRef.current?.setSelectionRange(at, at);
    });
  const pick = (person: CommentPerson) => {
    if (!mention) return;
    const next = insertMention(text, mention, person);
    setText(next.text);
    onText?.(next.text);
    setPicked((now) => (now.some((one) => one.id === person.id) ? now : [...now, person]));
    setMention(null);
    caretTo(next.caret);
  };
  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    if (await onSubmit(body, mentionsInText(body, mentioned()))) {
      dropKeptWords(keepKey);
      setText("");
      setPicked([]);
      setMention(null);
    }
  };
  useLayoutEffect(() => {
    if (!handle) return;
    handle.current = {
      submit: () => void submit(),
      focus: () => areaRef.current?.focus({ preventScroll: true }),
      startMention: () => {
        const caret = areaRef.current?.selectionStart ?? text.length;
        const before = text.slice(0, caret);
        const add = before && !/\s$/.test(before) ? " @" : "@";
        change(before + add + text.slice(caret), caret + add.length);
        caretTo(caret + add.length);
      },
    };
  });

  return (
    <div style={{ position: "relative" }}>
      <textarea
        ref={areaRef}
        className="pin-input"
        style={{ minHeight }}
        value={text}
        rows={1}
        maxLength={COMMENT_MAX_CHARS}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => change(event.target.value, event.target.selectionStart)}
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
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey || (enterSaves && !event.shiftKey))) {
            event.preventDefault();
            void submit();
          }
        }}
      />
      {matches.length > 0 ? (
        <div role="listbox" aria-label="People on this walkthrough" className="pin-card pin-menu" style={{ left: 0, top: "100%", width: 240 }}>
          {matches.map((person, index) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(person);
              }}
            >
              {personLabel(person)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The small box beside a new pin. */
function PinComposer({ place, people, keepKey, onSave }: {
  /** Where the new comment goes. */
  place: WordsPlace;
  keepKey: string;
  people: CommentPerson[];
  onSave: (body: string, mentions: string[]) => Promise<boolean>;
}) {
  const tip = useTooltip();
  const { cardRef, setCard, style } = useBesidePin("draft", 320);
  const box = useRef<BoxHandle | null>(null);
  const [text, setText] = useState(() => readKeptWords(keepKey)?.text ?? "");
  const [busy, setBusy] = useState(false);
  // State lags a render, so a double press could send two: this blocks the second at once.
  const sending = useRef(false);
  const discard = () => {
    dropKeptWords(keepKey);
    setPagePins({ draft: null });
  };
  const spot = `${place.floorId}:${place.pageIndex}:${place.x}:${place.y}`;
  // Typing with the focus elsewhere goes into the box, never to a tool key.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
      if (shouldIgnoreViewerHotkeyTarget(document.activeElement)) return;
      if (cardRef.current?.contains(document.activeElement)) return;
      box.current?.focus();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [cardRef]);
  // The words stay when the comment gets another spot: keep typing there.
  useEffect(() => {
    box.current?.focus();
  }, [spot]);
  const save = async (body: string, mentions: string[]) => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    const saved = await onSave(body, mentions);
    sending.current = false;
    setBusy(false);
    return saved;
  };
  return createPortal(
    <div ref={setCard} role="dialog" aria-label="New comment" data-pin-card="new" className="pin-card" style={style}>
      <PinTextBox handle={box} people={people} placeholder="Add a comment" autoFocus keepKey={keepKey} keepPlace={place} onSubmit={save} onText={setText} />
      <div className="pin-card__row" style={{ marginTop: 8, gap: 4 }}>
        <button type="button" className="pin-icon-btn" aria-label="Mention someone" {...tip("Mention someone", "below")} onClick={() => box.current?.startMention()}>
          @
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="pin-icon-btn" aria-label="Discard new comment" {...tip("Discard", "below")} onClick={discard}>
          ✕
        </button>
        <button
          type="button"
          className="pin-icon-btn pin-send-btn"
          aria-label="Save comment"
          {...tip("Save comment", "below")}
          disabled={!text.trim() || busy}
          onClick={() => box.current?.submit()}
        >
          <PinSendGlyph />
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** One comment's words, with the people it names in the accent. */
function Words({ comment, people }: { comment: AnnotationComment; people: readonly CommentPerson[] }) {
  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  return commentPieces(comment.body, comment.mentions, byId).map((piece, index) => (
    <span key={index} className={piece.mention ? "comments-mention" : undefined}>
      {piece.text}
    </span>
  ));
}

/** The card beside a pin: who and when, the words, the replies and a box for one more. */
function PinCard({ comment, replies, people, userId, canWrite }: {
  comment: AnnotationComment;
  replies: AnnotationComment[];
  people: CommentPerson[];
  userId: string | null;
  canWrite: boolean;
}) {
  const tip = useTooltip();
  const { walkthroughId } = comment;
  const { setCard, style } = useBesidePin(comment.id, 360);
  const { confirm, dialog } = useConfirmDialog();
  const [menuOpen, setMenuOpen] = useState(false);
  usePhoneBackLayer(menuOpen, () => setMenuOpen(false));
  const menuRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);
  const [editing, setEditing] = useState(false);
  const editBox = useRef<BoxHandle | null>(null);
  const editKey = keptWordsKey(userId, walkthroughId, `edit-${comment.id}`);
  const nameOf = (id: string | null) => (id ? personLabel(people.find((person) => person.id === id)) : "Former member");
  const mine = Boolean(userId) && comment.authorId === userId;
  const close = () => setPagePins({ openId: null });
  const tell = (refused: string | null) => {
    if (refused) showToast(refused);
    return !refused;
  };
  const resolve = async (resolved: boolean, quiet = false) => {
    if (!tell(await setCommentResolved(walkthroughId, comment.id, resolved))) return;
    // A resolved comment leaves the page, and its card with it.
    if (resolved && getPagePins().openId === comment.id) close();
    if (quiet) return;
    showToast(resolved ? "Comment resolved" : "Comment reopened", "success", {
      action: { label: "Undo", id: `pin:${comment.id}`, onClick: () => void resolve(!resolved, true) },
    });
  };
  const remove = async (target: AnnotationComment) => {
    const sure = await confirm({
      title: "Delete this comment?",
      message: target.id === comment.id && replies.length ? "It is removed for everyone. Replies stay." : "It is removed for everyone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (sure && tell(await deleteComment(walkthroughId, target.id)) && target.id === comment.id) close();
  };
  // Survey's rows, in Survey's order, with its icons (PagePinsHost.jsx).
  const menu = [
    { label: "Copy link", onClick: () => void copyCommentLink(walkthroughId, comment.id) },
    canWrite && { label: comment.resolvedAt ? "Reopen" : "Resolve", onClick: () => void resolve(!comment.resolvedAt) },
    mine && canWrite && { label: "Edit", icon: "edit", onClick: () => setEditing(true) },
    mine && canWrite && { label: "Delete", danger: true, onClick: () => void remove(comment) },
  ].filter((row) => row !== false);

  return createPortal(
    <>
      <div ref={setCard} role="dialog" aria-label="Comment" data-pin-card={comment.id} className="pin-card" style={style}>
        <div className="pin-card__row" style={{ marginBottom: 8 }}>
          <strong>Comment</strong>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            className="pin-icon-btn"
            aria-label="Open in the Comments panel"
            {...tip("Open in the Comments panel", "below")}
            onClick={() =>
              requestOpenComments({ walkthroughId, annotationId: null, floorId: comment.floorId, pageIndex: comment.pageIndex, commentId: comment.id })
            }
          >
            ⇱
          </button>
          <button type="button" className="pin-icon-btn" aria-label="Close" {...tip("Close", "below")} onClick={close}>
            ✕
          </button>
        </div>
        <div className="pin-card__row">
          <PinFace authorId={comment.authorId} people={people} size={24} />
          <span style={{ fontWeight: 600 }}>
            {nameOf(comment.authorId)}
            {mine ? " (you)" : ""}
          </span>
          <span className="pin-card__quiet">
            {comment.pending ? "Waiting to send" : commentTimeLabel(comment.createdAt)}
            {comment.editedAt ? " · edited" : ""}
          </span>
          <span style={{ flex: 1 }} />
          {comment.pending ? null : (
            <span ref={menuRef} style={{ position: "relative" }}>
              <button type="button" className="pin-icon-btn" aria-label="More" aria-haspopup="menu" aria-expanded={menuOpen} {...tip("More", "below")} onClick={() => setMenuOpen((now) => !now)}>
                ⋮
              </button>
              {menuOpen ? (
                <div role="menu" aria-label="Comment" className="hub-menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", minWidth: 150, whiteSpace: "nowrap" }}>
                  <MenuRows items={menu} tip={tip} tipSide="left" onClose={() => setMenuOpen(false)} />
                </div>
              ) : null}
            </span>
          )}
        </div>
        {editing ? (
          <div style={{ marginTop: 6 }}>
            <PinTextBox
              handle={editBox}
              people={people}
              placeholder="Edit comment"
              initial={comment.body}
              initialMentions={comment.mentions}
              autoFocus
              keepKey={editKey}
              onSubmit={async (body, mentions) => {
                const saved = tell(await editComment(walkthroughId, comment.id, body, mentions));
                if (saved) setEditing(false);
                return saved;
              }}
            />
            <div className="pin-card__row" style={{ justifyContent: "flex-end", gap: 4, marginTop: 6 }}>
              <button
                type="button"
                className="pin-text-btn"
                onClick={() => {
                  dropKeptWords(editKey);
                  setEditing(false);
                }}
              >
                Cancel
              </button>
              <button type="button" className="pin-text-btn pin-text-btn--strong" onClick={() => editBox.current?.submit()}>
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className="pin-card__words" style={{ margin: "6px 0 8px 32px" }}>
            <Words comment={comment} people={people} />
          </div>
        )}
        {replies.length > 0 ? (
          <div className="pin-card__replies app-scrollbar">
            {replies.map((reply) => (
              <div key={reply.id} className="pin-card__row" style={{ alignItems: "flex-start", padding: "4px 0" }}>
                <PinFace authorId={reply.authorId} people={people} size={20} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12 }}>
                    <span style={{ fontWeight: 600 }}>{nameOf(reply.authorId)}</span>{" "}
                    <span className="pin-card__quiet">{reply.pending ? "Waiting to send" : commentTimeLabel(reply.createdAt)}</span>
                    {canWrite && reply.authorId === userId && !reply.pending ? (
                      <button type="button" className="pin-text-btn" style={{ padding: "0 4px", marginLeft: 4 }} onClick={() => void remove(reply)}>
                        Delete
                      </button>
                    ) : null}
                  </div>
                  <div className="pin-card__words">
                    <Words comment={reply} people={people} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {comment.resolvedAt ? (
          <div className="pin-card__row pin-card__quiet" style={{ gap: 6, margin: "0 0 2px 32px" }}>
            <span>{resolvedWords(comment, userId, nameOf(comment.resolvedBy))}</span>
            {canWrite ? (
              <button type="button" className="pin-text-btn pin-text-btn--strong" style={{ padding: "0 4px" }} onClick={() => void resolve(false)}>
                Reopen
              </button>
            ) : null}
          </div>
        ) : canWrite && !comment.pending ? (
          <PinTextBox
            people={people}
            placeholder="Add a reply"
            enterSaves
            minHeight={32}
            keepKey={keptWordsKey(userId, walkthroughId, `reply-${comment.id}`)}
            onSubmit={async (body, mentions) =>
              tell(
                await postComment({
                  walkthroughId,
                  floorId: comment.floorId,
                  pageIndex: comment.pageIndex,
                  annotationId: null,
                  threadId: comment.id,
                  body,
                  mentions,
                }),
              )
            }
          />
        ) : null}
      </div>
      {dialog}
    </>,
    document.body,
  );
}

/** "Resolved by you · Just now", as in Survey. */
export function resolvedWords(comment: AnnotationComment, userId: string | null, resolver: string): string {
  const by = comment.resolvedBy ? ` by ${comment.resolvedBy === userId ? "you" : resolver}` : "";
  return `Resolved${by} · ${commentTimeLabel(comment.resolvedAt ?? "")}`;
}

/** The page under a press, when the press is on the page itself. */
function pageUnder(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element) || target.closest("[data-page-pin-anchor], [data-pin-card]")) return null;
  const page = target.closest<HTMLElement>("[data-page-key]");
  return page?.closest('[data-testid="viewer-viewport"]') ? page : null;
}

/** The page comments of the walkthrough in front. Mounted once by its viewer. */
export function PagePins({ walkthroughId, live, canWrite, activeTool, onArm }: {
  walkthroughId: string;
  /** The walkthrough is in front and its comments are in an account. */
  live: boolean;
  canWrite: boolean;
  activeTool: ToolId;
  /** Puts the page's tool back to Pan, so nothing else takes the press. */
  onArm: () => void;
}) {
  const { comments, people, userId, keepsPins } = useComments(walkthroughId, live);
  const armed = usePagePins((state) => live && state.armedFor === walkthroughId);
  const draft = usePagePins((state) => (live && state.draft?.walkthroughId === walkthroughId ? state.draft : null));
  const openId = usePagePins((state) => (live ? state.openId : null));
  const moving = usePagePins((state) => (live ? state.moving : null));
  const ready = canWrite && Boolean(userId) && keepsPins !== false;

  useEffect(() => {
    if (!live) return;
    return () => setPagePins({ armedFor: null, draft: null, openId: null, moving: null });
  }, [live, walkthroughId]);

  // A comment that was being typed when the page went comes back in its box,
  // once its page is on screen: the box takes the keys, so it never opens over
  // another page.
  const newKey = keptWordsKey(userId, walkthroughId, "new");
  useEffect(() => {
    if (!live || !ready || getPagePins().draft) return;
    const place = readKeptWords(newKey)?.place;
    if (place) setPagePins({ draft: { walkthroughId, ...place, returned: true } });
  }, [live, newKey, ready, walkthroughId]);
  const [returnedSeen, setReturnedSeen] = useState(false);
  const waitsForPage = Boolean(draft?.returned) && !returnedSeen;
  useEffect(() => {
    if (!waitsForPage) return;
    const timer = window.setInterval(() => {
      const pin = document.querySelector('[data-page-pin-anchor="draft"]')?.getBoundingClientRect();
      if (pin && pin.top > 0 && pin.bottom < window.innerHeight && pin.right > 0 && pin.left < window.innerWidth) setReturnedSeen(true);
    }, 250);
    return () => window.clearInterval(timer);
  }, [waitsForPage]);

  useEffect(() => {
    if (!live || !ready) return;
    const arm = (event: Event) => {
      if ((event as CustomEvent<{ walkthroughId: string }>).detail?.walkthroughId !== walkthroughId) return;
      event.preventDefault();
      onArm();
      setPagePins({ armedFor: walkthroughId, openId: null });
    };
    window.addEventListener(ARM_PAGE_COMMENT_EVENT, arm);
    setPagePins({ readyFor: walkthroughId });
    return () => {
      window.removeEventListener(ARM_PAGE_COMMENT_EVENT, arm);
      setPagePins({ readyFor: null });
    };
  }, [live, onArm, ready, walkthroughId]);

  // Shift+N is Page comment (N places a Node here); again puts it down.
  useEffect(() => {
    if (!live || !ready) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || eventChord(event) !== PAGE_COMMENT_CHORD) return;
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      event.preventDefault();
      if (getPagePins().armedFor === walkthroughId) putPageCommentDown();
      else requestPageComment(walkthroughId);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [live, ready, walkthroughId]);

  // Another tool's key puts the page comment down.
  useEffect(() => {
    if (armed && activeTool !== "pan") putPageCommentDown();
  }, [activeTool, armed]);

  // While it is on, a press that lifts where it went down puts a comment
  // there. A finger still scrolls and pinches the page.
  useEffect(() => {
    if (!armed) return;
    document.documentElement.setAttribute("data-page-comment-armed", "");
    let start: { id: number; x: number; y: number } | null = null;
    const down = (event: PointerEvent) => {
      if (event.button > 0 || !pageUnder(event.target)) return;
      start = event.isPrimary ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
      if (event.pointerType !== "touch") event.stopPropagation();
    };
    const up = (event: PointerEvent) => {
      const from = start;
      start = null;
      const page = pageUnder(event.target);
      if (!from || from.id !== event.pointerId || !page) return;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > TAP_SLOP) return;
      const key = parsePageKey(page.dataset.pageKey);
      const point = pointOnPage(page, event.clientX, event.clientY);
      if (!key || !point) return;
      // The box opens now; a finger's own click, still to come, must not land on it.
      if (event.pointerType === "touch") swallowNextClick(document);
      setPagePins({ draft: { walkthroughId, ...key, ...point }, openId: null });
    };
    const cancel = () => {
      start = null;
    };
    // The page's own layers never hear the click, and focus stays where it is.
    const swallow = (event: MouseEvent) => {
      if (event.button > 0 || !pageUnder(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("mousedown", swallow, true);
    window.addEventListener("click", swallow, true);
    window.addEventListener("dblclick", swallow, true);
    return () => {
      document.documentElement.removeAttribute("data-page-comment-armed");
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("mousedown", swallow, true);
      window.removeEventListener("click", swallow, true);
      window.removeEventListener("dblclick", swallow, true);
    };
  }, [armed, walkthroughId]);

  // On a phone Back shuts the box or the card, and the walkthrough stays. The
  // words of a new comment are kept for the next one.
  usePhoneBackLayer(Boolean(draft || openId), () => setPagePins({ draft: null, openId: null }));

  // Escape shuts the box or the card first, then puts the tool down.
  useEffect(() => {
    if (!live) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const now = getPagePins();
      if (!now.draft && !now.openId && now.armedFor !== walkthroughId) return;
      // The question over the card (Delete this comment?) takes its own Escape.
      if (document.querySelector('[role="alertdialog"]')) return;
      // So does a menu or the people list open in the card: the card, and the
      // words being written in it, stay.
      if (document.querySelector('[data-pin-card] :is([role="menu"], [role="listbox"])')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (now.draft || now.openId) setPagePins({ draft: null, openId: null });
      else putPageCommentDown();
    };
    // A press outside an open card shuts it, as every popover does.
    const onPointerDown = (event: PointerEvent) => {
      if (!getPagePins().openId || !(event.target instanceof Element)) return;
      if (event.target.closest('[data-pin-card], [data-page-pin-anchor], [role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [data-toast-stack]')) return;
      const { openId } = getPagePins();
      endUnlessPinch(event, () => {
        if (getPagePins().openId === openId) setPagePins({ openId: null });
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [live, walkthroughId]);

  // A click opens the card; an editor's drag moves the pin on its page.
  const press = useCallback(
    (comment: AnnotationComment | null) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button > 0) return;
      event.stopPropagation();
      event.preventDefault();
      if (!comment) return;
      const pin = event.currentTarget;
      const page = pin.closest<HTMLElement>("[data-page-key]");
      const { pointerId, clientX, clientY } = event;
      const mayMove = canWrite && !comment.pending && Boolean(page);
      let dragging = false;
      const move = (now: PointerEvent) => {
        if (now.pointerId !== pointerId || !mayMove) return;
        if (!dragging && Math.hypot(now.clientX - clientX, now.clientY - clientY) < DRAG_SLOP) return;
        if (!dragging) document.documentElement.style.setProperty("cursor", "grabbing");
        dragging = true;
        const point = pointOnPage(page!, now.clientX, now.clientY);
        if (point) setPagePins({ moving: { id: comment.id, ...point } });
      };
      const finish = (now: PointerEvent) => {
        if (now.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", finish, true);
        window.removeEventListener("pointercancel", finish, true);
        document.documentElement.style.removeProperty("cursor");
        const to = getPagePins().moving;
        if (dragging) {
          if (now.type === "pointerup" && to) {
            void moveCommentPin(walkthroughId, comment, { x: to.x, y: to.y }).then((refused) => {
              if (refused) showToast(refused);
            });
          }
          setPagePins({ moving: null });
        } else if (now.type === "pointerup") {
          setPagePins({ openId: getPagePins().openId === comment.id ? null : comment.id, draft: null });
        }
      };
      // On window: the viewer's own pan may take the pointer while it moves.
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", finish, true);
      window.addEventListener("pointercancel", finish, true);
    },
    [canWrite, walkthroughId],
  );

  const pages = useMemo(() => {
    const byPage = new Map<string, { floorId: string; pageIndex: number; pins: AnnotationComment[] }>();
    const at = (floorId: string, pageIndex: number) => {
      const key = `${floorId}:${pageIndex}`;
      let page = byPage.get(key);
      if (!page) byPage.set(key, (page = { floorId, pageIndex, pins: [] }));
      return page;
    };
    for (const comment of comments) {
      if (!comment.pin || comment.threadId || comment.deletedAt) continue;
      // A resolved one is off the page unless its card is open.
      if (comment.resolvedAt && comment.id !== openId) continue;
      at(comment.floorId, comment.pageIndex).pins.push(comment);
    }
    if (draft) at(draft.floorId, draft.pageIndex);
    return [...byPage.entries()];
  }, [comments, draft, openId]);
  const open = openId ? comments.find((comment) => comment.id === openId && comment.pin && !comment.deletedAt) : null;
  const passThrough = !takesPress(activeTool);

  if (!live) return null;
  return (
    <>
      {pages.map(([key, page]) => (
        <PortalToPageWrapper key={key} floorId={page.floorId} pageIndex={page.pageIndex}>
          {page.pins.map((comment) => (
            <Pin
              key={comment.id}
              pin={{ id: comment.id, authorId: comment.authorId, ...(moving?.id === comment.id ? moving : comment.pin!) }}
              people={people}
              open={openId === comment.id}
              faded={Boolean(draft)}
              canMove={canWrite && !comment.pending}
              passThrough={passThrough}
              onPress={press(comment)}
            />
          ))}
          {draft && key === `${draft.floorId}:${draft.pageIndex}` ? (
            <Pin
              pin={{ id: null, authorId: userId, x: draft.x, y: draft.y }}
              people={people}
              open
              faded={false}
              canMove={false}
              passThrough={passThrough}
              onPress={press(null)}
            />
          ) : null}
        </PortalToPageWrapper>
      ))}
      {draft && !waitsForPage ? (
        <PinComposer
          place={draft}
          keepKey={newKey}
          people={people}
          onSave={async (body, mentions) => {
            const { floorId, pageIndex, x, y } = draft;
            const refused = await postComment({ walkthroughId, floorId, pageIndex, annotationId: null, threadId: null, pin: { x, y }, body, mentions });
            if (refused) {
              showToast(refused);
              return false;
            }
            setPagePins({ draft: null });
            return true;
          }}
        />
      ) : null}
      {open && !draft ? (
        <PinCard
          key={open.id}
          comment={open}
          replies={comments.filter((comment) => comment.threadId === open.id && !comment.deletedAt)}
          people={people}
          userId={userId}
          canWrite={canWrite}
        />
      ) : null}
    </>
  );
}
