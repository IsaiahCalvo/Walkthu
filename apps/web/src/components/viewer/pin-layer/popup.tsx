"use client";
import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import {
  useFloating,
  autoUpdate,
  flip,
  shift,
  arrow,
  offset,
  FloatingPortal,
  FloatingArrow,
} from "@floating-ui/react";
import {
  POPUP_CARD_CLASS,
  POPUP_BODY_CLASS,
  POPUP_BTN_GHOST_CLASS,
  POPUP_SECTION_CLASS,
  POPUP_SECTION_EYEBROW_CLASS,
  POPUP_TAIL_FILL,
  POPUP_TAIL_STROKE,
} from "./popup-styles";
import { PopupHeader } from "./popup-header";
import { usePopupDrag } from "./popup-drag";
import { TipTapEditor } from "./tiptap-editor";
import { TIPTAP_EDITOR_COMPACT_MIN_H } from "./tiptap-editor-styles";
import { isNotesEmpty } from "./smart-delete-behavior";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { upsertNodeNotesAction } from "@/app/actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { MediaCarousel } from "./media-carousel";
import { AudioCarousel } from "./audio-carousel";
import type { PinLayerAction, PinLayerState } from "./pin-state";
import type { NodeRecord, NoteRecord, MediaRecord } from "@/lib/walkthroughs";

const POPUP_DRAG_RADIUS_PX = 200; // D-22 / UI-SPEC default
const NOTES_DEBOUNCE_MS = 750;
const MAX_MEDIA_FILES = 10; // UI-SPEC default: max-files-at-once 10

export type PopupProps = {
  walkthroughId: string;
  node: NodeRecord;
  pinElement: HTMLElement | null;
  freshFocus: boolean; // D-04: select-all title on freshly-placed pin
  state: PinLayerState;
  dispatch: Dispatch<PinLayerAction>;
  /** Per-pin notes — used to decide Add notes button vs editor (D-25). */
  notes: NoteRecord | null;
  /** Per-pin photo + video assets — renders MEDIA carousel when non-empty (D-29). */
  nodeMedia: MediaRecord[];
  /** Per-pin audio assets — renders AUDIO carousel when non-empty (D-29). */
  nodeAudio: MediaRecord[];
};

export function Popup({
  walkthroughId,
  node,
  pinElement,
  freshFocus,
  state,
  dispatch,
  notes,
  nodeMedia,
  nodeAudio,
}: PopupProps) {
  const arrowRef = useRef<SVGSVGElement>(null);
  // headerRef is declared here and passed into <PopupHeader> so usePopupDrag can
  // attach pointer listeners to the header element (PATTERNS.md §popup.tsx).
  const headerRef = useRef<HTMLElement | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);

  const { refs, floatingStyles, context, update } = useFloating({
    open: true,
    whileElementsMounted: autoUpdate,
    placement: "right-start",
    middleware: [
      offset(12),
      flip({ padding: 16 }),
      shift({ padding: 16 }),
      arrow({ element: arrowRef }),
    ],
    elements: { reference: pinElement },
  });

  // RESEARCH.md Pitfall 5: autoUpdate doesn't watch CSS transform changes.
  // When the pin drags, the parent re-renders us with a new pinElement bounding
  // rect — call update() to reposition. The visual drag offset (below) is applied
  // via inline transform so Floating UI's base anchor stays put.
  useEffect(() => {
    if (state.dragPinId === node.id) update();
  }, [state.dragPinId, node.id, update]);

  usePopupDrag(headerRef, true, POPUP_DRAG_RADIUS_PX, {
    onDragStart: () => {
      console.log("[popup:drag:start]", { nodeId: node.id });
      setDragOffset({ dx: 0, dy: 0 });
    },
    onDragMove: (off) => {
      console.log("[popup:drag:move]", off);
      setDragOffset(off);
    },
    // Snap-back: clear inline offset; Floating UI re-anchors on the next frame.
    onDragEnd: () => {
      console.log("[popup:drag:end]");
      setDragOffset(null);
    },
  });

  // Floating UI sets `transform: translate(...)` for positioning. If we also
  // set `transform: translate(...)` via offsetStyle, the spread on
  // `style={{ ...floatingStyles, ...offsetStyle }}` makes offsetStyle win and
  // the popup loses its anchor — the user sees the popup not move. Compose by
  // appending our drag-offset translate to whatever transform Floating UI
  // already produced. Surfaced during Plan 03-09 manual verification.
  const composedStyle: React.CSSProperties = dragOffset
    ? {
        ...floatingStyles,
        transform: `${floatingStyles.transform ?? ""} translate(${dragOffset.dx}px, ${dragOffset.dy}px)`.trim(),
      }
    : floatingStyles;

  if (typeof window !== "undefined") {
    console.log("[popup:render]", {
      nodeId: node.id,
      hasDragOffset: dragOffset !== null,
      dragOffset,
      floatingTransform: floatingStyles.transform,
      composedTransform: composedStyle.transform,
    });
  }

  // D-25: notes section state.
  // initialNotes: prefer localStorage draft (POP-08 / D-36), then notes.text from DB.
  const notesKey = draftKey.node(walkthroughId, node.id, "notes");
  const initialNotes = readDraft(notesKey) ?? notes?.text ?? null;
  const hasExistingNotes = !isNotesEmpty(initialNotes);

  // notesEditing starts true if there are already notes (D-25: "editor stays" once notes exist).
  const [notesEditing, setNotesEditing] = useState(hasExistingNotes);
  const [notesContent, setNotesContent] = useState<string | null>(initialNotes);
  const [, startNotesSave] = useTransition();
  const notesDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hidden file input ref for Add media (D-26).
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cleanup debounce timer on unmount.
  useEffect(() => () => {
    if (notesDebounceTimer.current) clearTimeout(notesDebounceTimer.current);
  }, []);

  function handleNotesChange(json: string) {
    setNotesContent(json);
    writeDraft(notesKey, json);
    if (notesDebounceTimer.current) clearTimeout(notesDebounceTimer.current);
    notesDebounceTimer.current = setTimeout(() => {
      startNotesSave(async () => {
        const result = await upsertNodeNotesAction({ nodeId: node.id, text: json });
        if (result.ok) {
          clearDraft(notesKey);
          window.dispatchEvent(
            new CustomEvent("walkthrough.notes.saved", {
              detail: { walkthroughId, scope: "node", id: node.id },
            })
          );
        }
      });
    }, NOTES_DEBOUNCE_MS);
  }

  // Add media file picker handler (D-26).
  // Uploads up to MAX_MEDIA_FILES files via uploadPinMedia (Plan 03 helper).
  function onFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    // Reset so the same files can be re-selected if needed.
    e.target.value = "";
    for (const file of files) {
      void uploadPinMedia({ nodeId: node.id, file }).then((result) => {
        if (!result.ok && process.env.NODE_ENV !== "production") {
          console.warn("[uploadPinMedia]", result.reason);
        }
      });
    }
  }

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={composedStyle}
        data-testid="pin-popup"
        data-pin-id={node.id}
        className={POPUP_CARD_CLASS}
      >
        <PopupHeader
          headerRef={headerRef}
          walkthroughId={walkthroughId}
          nodeId={node.id}
          initialTitle={node.title}
          freshFocus={freshFocus}
          dispatch={dispatch}
        />

        <div className={POPUP_BODY_CLASS}>
          {/* ── Add media button (persistent per D-24) ── */}
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => fileInputRef.current?.click()}
          >
            Add media
          </button>
          {/* Hidden file input — accept image/* + video/*, multi-select up to 10 (UI-SPEC default) */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={onFilesSelected}
            className="hidden"
            aria-hidden
          />

          {/* MEDIA section — D-29: only render when items exist */}
          {nodeMedia.length > 0 && (
            <section className={POPUP_SECTION_CLASS}>
              <h4 className={POPUP_SECTION_EYEBROW_CLASS}>MEDIA</h4>
              <MediaCarousel items={nodeMedia} thumbSize="compact" />
            </section>
          )}

          {/* ── Add audio button (persistent per D-24) ── */}
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => dispatch({ type: "AUDIO_MODAL_OPENED", pinId: node.id })}
          >
            Add audio
          </button>

          {/* AUDIO section — D-29: only render when items exist */}
          {nodeAudio.length > 0 && (
            <section className={POPUP_SECTION_CLASS}>
              <h4 className={POPUP_SECTION_EYEBROW_CLASS}>AUDIO</h4>
              <AudioCarousel items={nodeAudio} thumbSize="compact" />
            </section>
          )}

          {/* ── Add notes / NOTES section (D-25) ──
              Section ordering per UI-SPEC §"Asset & Layout Contracts": MEDIA → AUDIO → NOTES. */}
          {!notesEditing && (
            <button
              type="button"
              data-no-drag
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => setNotesEditing(true)}
            >
              Add notes
            </button>
          )}

          {notesEditing && (
            <section className={POPUP_SECTION_CLASS}>
              <h4 className={POPUP_SECTION_EYEBROW_CLASS}>NOTES</h4>
              <div className={TIPTAP_EDITOR_COMPACT_MIN_H}>
                <TipTapEditor
                  content={notesContent}
                  placeholder="Type notes for this pin…"
                  density="compact"
                  onChange={handleNotesChange}
                />
              </div>
            </section>
          )}
        </div>

        <FloatingArrow
          ref={arrowRef}
          context={context}
          fill={POPUP_TAIL_FILL}
          stroke={POPUP_TAIL_STROKE}
          strokeWidth={1}
        />
      </div>
    </FloatingPortal>
  );
}
