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
import type { PinLayerAction, PinLayerState } from "./pin-state";
import type { NodeRecord, NoteRecord } from "@/lib/walkthroughs";

const POPUP_DRAG_RADIUS_PX = 200; // D-22 / UI-SPEC default
const NOTES_DEBOUNCE_MS = 750;

export type PopupProps = {
  walkthroughId: string;
  node: NodeRecord;
  pinElement: HTMLElement | null;
  freshFocus: boolean; // D-04: select-all title on freshly-placed pin
  state: PinLayerState;
  dispatch: Dispatch<PinLayerAction>;
  /** Per-pin notes — used to decide Add notes button vs editor (D-25). */
  notes: NoteRecord | null;
};

export function Popup({
  walkthroughId,
  node,
  pinElement,
  freshFocus,
  state,
  dispatch,
  notes,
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
    onDragStart: () => setDragOffset({ dx: 0, dy: 0 }),
    onDragMove: (off) => setDragOffset(off),
    // Snap-back: clear inline offset; Floating UI re-anchors on the next frame.
    onDragEnd: () => setDragOffset(null),
  });

  const offsetStyle = dragOffset
    ? { transform: `translate(${dragOffset.dx}px, ${dragOffset.dy}px)` }
    : undefined;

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

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={{ ...floatingStyles, ...offsetStyle }}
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
          onExpandToSidebar={() => {
            // Plan 07 wires the sidebar; dispatch both actions and let pin-layer.tsx route the result.
            dispatch({ type: "SIDEBAR_OPENED", pinId: node.id });
            dispatch({ type: "POPUP_CLOSED", pinId: node.id });
          }}
        />

        <div className={POPUP_BODY_CLASS}>
          {/* PERSISTENT BUTTONS (D-24) — Add media and Add audio wired in Plan 08. */}
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => {
              /* Plan 08 wires Add media file picker */
            }}
          >
            Add media
          </button>
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => {
              /* Plan 08 wires Add audio modal */
            }}
          >
            Add audio
          </button>

          {/* D-25: Add notes button — shown only when no notes exist yet in this session.
              On click, transforms into the TipTap compact editor and stays as editor
              on subsequent popup opens (as long as notes are non-empty). */}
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

          {/* Plans 08 mounts MEDIA + AUDIO carousel sections here. */}

          {/* D-25 / D-30: TipTap compact notes editor — shown after "Add notes" clicked,
              or on popup reopen when notes exist (hasExistingNotes). */}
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
