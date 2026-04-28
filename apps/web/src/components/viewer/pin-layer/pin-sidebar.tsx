"use client";

import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import { TipTapEditor } from "./tiptap-editor";
import { POPUP_BTN_GHOST_CLASS } from "./popup-styles";
import {
  SIDEBAR_OUTER_CLASS,
  SIDEBAR_OPEN_CLASS,
  SIDEBAR_CLOSED_CLASS,
  SIDEBAR_HEAD_CLASS,
  SIDEBAR_TITLE_INPUT_CLASS,
  SIDEBAR_HEAD_BTN_CLASS,
  SIDEBAR_BODY_CLASS,
  SIDEBAR_SECTION_CLASS,
  SIDEBAR_SECTION_EYEBROW_CLASS,
} from "./pin-sidebar-styles";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { updateNodeAction, upsertNodeNotesAction } from "@/app/actions";
import { TIPTAP_EDITOR_FULL_MIN_H } from "./tiptap-editor-styles";
import type { PinLayerAction } from "./pin-state";
import type { NodeRecord, NoteRecord } from "@/lib/walkthroughs";

const NOTES_DEBOUNCE_MS = 750;

export type PinSidebarProps = {
  walkthroughId: string;
  open: boolean;
  node: NodeRecord | null;
  notes: NoteRecord | null;
  dispatch: Dispatch<PinLayerAction>;
};

export function PinSidebar({
  walkthroughId,
  open,
  node,
  notes,
  dispatch,
}: PinSidebarProps) {
  // Render the panel always (so the slide-out animation plays); inner content
  // only renders when `open` is true and `node` is non-null (avoids stale flash on close).
  const showInner = open && node !== null;

  const titleKey = node ? draftKey.node(walkthroughId, node.id, "title") : null;
  const notesKey = node ? draftKey.node(walkthroughId, node.id, "notes") : null;

  // React-19 idiomatic prop sync: track last-seen nodeId and reset local state when it changes.
  const [lastSeenNodeId, setLastSeenNodeId] = useState<string | null>(node?.id ?? null);
  const [titleVal, setTitleVal] = useState<string>(node?.title ?? "");
  const [notesContent, setNotesContent] = useState<string | null>(
    node ? (readDraft(draftKey.node(walkthroughId, node?.id ?? "", "notes")) ?? notes?.text ?? null) : null
  );

  if (node?.id !== lastSeenNodeId) {
    // Flush state for the new node without a render cycle via "derived state from props" pattern.
    setLastSeenNodeId(node?.id ?? null);
    setTitleVal(node?.title ?? "");
    setNotesContent(
      node
        ? (readDraft(draftKey.node(walkthroughId, node.id, "notes")) ?? notes?.text ?? null)
        : null
    );
  }

  const [, startTitleSave] = useTransition();
  const [, startNotesSave] = useTransition();

  // Notes auto-save with 750ms debounce (D-38 / UI-SPEC auto-save debounce).
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleTitleBlur() {
    if (!node || !titleKey) return;
    const trimmed = titleVal.trim();
    if (trimmed === node.title.trim()) {
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      setTitleVal(node.title);
      clearDraft(titleKey);
      return;
    }
    startTitleSave(async () => {
      const result = await updateNodeAction({ nodeId: node.id, title: trimmed });
      if (result.ok) {
        clearDraft(titleKey);
        window.dispatchEvent(
          new CustomEvent("walkthrough.node.updated", {
            detail: { walkthroughId, nodeId: node.id, fields: { title: trimmed } },
          })
        );
      } else {
        setTitleVal(node.title);
      }
    });
  }

  function handleNotesChange(json: string) {
    if (!node || !notesKey) return;
    setNotesContent(json);
    writeDraft(notesKey, json);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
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

  // Cleanup debounce timer on unmount.
  useEffect(() => () => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
  }, []);

  return (
    <aside
      data-testid="pin-sidebar"
      data-open={open}
      className={`${SIDEBAR_OUTER_CLASS} ${open ? SIDEBAR_OPEN_CLASS : SIDEBAR_CLOSED_CLASS}`}
      aria-hidden={!open}
    >
      {showInner && node && (
        <>
          <header className={SIDEBAR_HEAD_CLASS}>
            <input
              data-testid="sidebar-title"
              value={titleVal}
              onChange={(e) => {
                setTitleVal(e.target.value);
                if (titleKey) writeDraft(titleKey, e.target.value);
              }}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
              }}
              placeholder="Untitled node"
              aria-label="Pin title"
              className={SIDEBAR_TITLE_INPUT_CLASS}
            />

            {/* ⇲ collapse to popup (POP-04): dispatches SIDEBAR_CLOSED + re-opens the popup */}
            <button
              type="button"
              aria-label="Collapse to popup"
              title="Collapse to popup"
              onClick={() => {
                dispatch({ type: "SIDEBAR_CLOSED" });
                dispatch({ type: "POPUP_OPENED", pinId: node.id });
              }}
              className={SIDEBAR_HEAD_BTN_CLASS}
            >
              ⇲
            </button>

            {/* × close: POP-05 verbatim — does NOT auto-reopen the popup */}
            <button
              type="button"
              aria-label="Close sidebar"
              title="Close"
              onClick={() => dispatch({ type: "SIDEBAR_CLOSED" })}
              className={SIDEBAR_HEAD_BTN_CLASS}
            >
              ×
            </button>
          </header>

          <div className={SIDEBAR_BODY_CLASS}>
            {/* Persistent Add buttons (D-24) — Plans 07/08: Add media + audio wired in Plan 08 */}
            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => { /* Plan 08 wires Add media file picker */ }}
            >
              Add media
            </button>
            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => { /* Plan 08 wires Add audio modal */ }}
            >
              Add audio
            </button>

            {/* Notes section — full TipTap toolbar (D-30 / D-31) */}
            <section className={SIDEBAR_SECTION_CLASS}>
              <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>NOTES</h3>
              <div className={TIPTAP_EDITOR_FULL_MIN_H}>
                <TipTapEditor
                  content={notesContent}
                  placeholder="Type notes for this pin…"
                  density="full"
                  onChange={handleNotesChange}
                />
              </div>
            </section>

            {/* Plan 08 mounts MEDIA + AUDIO carousel sections here. */}
          </div>
        </>
      )}
    </aside>
  );
}
