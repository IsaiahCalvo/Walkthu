"use client";

import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import { TipTapEditor } from "./tiptap-editor";
import {
  DRAWER_OUTER_CLASS,
  DRAWER_OPEN_CLASS,
  DRAWER_CLOSED_CLASS,
  DRAWER_HEAD_CLASS,
  DRAWER_TITLE_CLASS,
  DRAWER_CLOSE_BTN_CLASS,
  DRAWER_BODY_CLASS,
} from "./notes-drawer-styles";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { upsertWalkthroughNotesAction } from "@/app/actions";
import type { PinLayerAction } from "./pin-state";
import type { NoteRecord } from "@/lib/walkthroughs";

const NOTES_DEBOUNCE_MS = 750;

export type NotesDrawerProps = {
  walkthroughId: string;
  open: boolean;
  /** Walkthrough-wide notes row — walkthroughId set, nodeId/floorId both null (D-33). */
  notes: NoteRecord | null;
  dispatch: Dispatch<PinLayerAction>;
};

/**
 * Walkthrough-wide notes drawer (360px slide-in from right).
 *
 * Mutually exclusive with PinSidebar — reducer enforces mutex on DRAWER_TOGGLED (D-35).
 * Auto-saves 750ms after last keystroke via upsertWalkthroughNotesAction (D-33 / NOTE-02).
 * Draft persists in localStorage under draftKey.drawer(walkthroughId) (D-36/D-37/D-38).
 */
export function NotesDrawer({
  walkthroughId,
  open,
  notes,
  dispatch,
}: NotesDrawerProps) {
  const drawerKey = draftKey.drawer(walkthroughId);

  // Initialise from localStorage draft first (D-38: survives accidental close).
  const [content, setContent] = useState<string | null>(() => {
    return readDraft(drawerKey) ?? notes?.text ?? null;
  });

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, startSave] = useTransition();

  function handleChange(json: string) {
    setContent(json);
    writeDraft(drawerKey, json);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      startSave(async () => {
        const result = await upsertWalkthroughNotesAction({ walkthroughId, text: json });
        if (result.ok) {
          clearDraft(drawerKey);
          window.dispatchEvent(
            new CustomEvent("walkthrough.notes.saved", {
              detail: { walkthroughId, scope: "walkthrough", id: walkthroughId },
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
      data-testid="notes-drawer"
      data-open={open}
      className={`${DRAWER_OUTER_CLASS} ${open ? DRAWER_OPEN_CLASS : DRAWER_CLOSED_CLASS}`}
      aria-hidden={!open}
    >
      <header className={DRAWER_HEAD_CLASS}>
        <h2 className={DRAWER_TITLE_CLASS}>Walkthrough notes</h2>
        <button
          type="button"
          aria-label="Close notes"
          title="Close"
          onClick={() => dispatch({ type: "DRAWER_TOGGLED", force: false })}
          className={DRAWER_CLOSE_BTN_CLASS}
        >
          ×
        </button>
      </header>

      <div className={DRAWER_BODY_CLASS}>
        {/* Only mount TipTap editor when drawer is open (saves memory; avoids stale content). */}
        {open && (
          <TipTapEditor
            content={content}
            placeholder="Notes for the whole walkthrough — type anything you want to remember."
            density="full"
            onChange={handleChange}
          />
        )}
      </div>
    </aside>
  );
}
