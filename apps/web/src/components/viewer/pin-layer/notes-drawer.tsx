"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NoteRecord } from "@/lib/walkthroughs";
import {
  draftKey,
  readDraft,
  readDraftBaseVersion,
  writeDraft,
} from "./pin-draft-persistence";
import { enqueueNoteSave } from "./note-save-queue";
import {
  applyNoteSaveResult,
  getNoteConflict,
  resolveNoteBaseVersion,
} from "./note-conflict-store";
import { NoteConflictBanner } from "./note-conflict-banner";
import { useNoteConflictResolution } from "./use-note-conflict-resolution";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import { isNotesEmpty } from "./smart-delete-behavior";
import {
  DRAWER_BODY_CLASS,
  DRAWER_CLOSED_CLASS,
  DRAWER_CLOSE_BTN_CLASS,
  DRAWER_HEAD_CLASS,
  DRAWER_OPEN_CLASS,
  DRAWER_OUTER_CLASS,
  DRAWER_TITLE_CLASS,
} from "./notes-drawer-styles";

const NOTES_DEBOUNCE_MS = 750;
const NOTES_RAIL_ROOT_ID = "viewer-notes-rail-root";
const NOTES_RAIL_OPEN_WIDTH = "300px";
const NOTES_RAIL_CLOSED_WIDTH = "82px";

function subscribeToNotesRailRoot(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const frame = window.requestAnimationFrame(onStoreChange);
  return () => window.cancelAnimationFrame(frame);
}

function getNotesRailRootSnapshot() {
  if (typeof document === "undefined") return null;
  return document.getElementById(NOTES_RAIL_ROOT_ID);
}

function getServerNotesRailRootSnapshot() {
  return null;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {open ? <path d="M4 2.5 7.5 6 4 9.5" /> : <path d="M8 2.5 4.5 6 8 9.5" />}
    </svg>
  );
}

export type NotesDrawerProps = {
  walkthroughId: string;
  open: boolean;
  /** Walkthrough-wide notes row, with nodeId/floorId both null. */
  notes: NoteRecord | null;
  notesLoaded?: boolean;
  /**
   * Plan 03-09: in-session cached text from PinLayer state. Preferred over
   * `notes.text` so close+reopen retains current-session edits even though
   * the upsert action does not revalidate the route.
   */
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
  // Phase 03.5-03 (D-11): toolbar loadout state, threaded into the drawer's editor.
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
};

export function NotesDrawer({
  walkthroughId,
  open,
  notes,
  notesLoaded,
  recentText,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
}: NotesDrawerProps) {
  const drawerKey = draftKey.drawer(walkthroughId);

  const [content, setContent] = useState<string | null>(() => {
    const draft = readDraft(drawerKey);
    const dbText = notes?.text ?? null;
    const sessionText = recentText ?? null;
    const chosen = draft ?? sessionText ?? dbText ?? null;
    return chosen;
  });
  const contentRef = useRef(content);
  contentRef.current = content;
  const noteVersionRef = useRef(notes?.version);
  noteVersionRef.current = notes?.version;
  const notesLoadedRef = useRef(notesLoaded);
  notesLoadedRef.current = notesLoaded;
  const noteCountedRef = useRef(
    !isNotesEmpty(readDraft(drawerKey) ?? recentText ?? notes?.text ?? null),
  );
  const portalTarget = useSyncExternalStore(
    subscribeToNotesRailRoot,
    getNotesRailRootSnapshot,
    getServerNotesRailRootSnapshot,
  );

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPendingDebounce = useCallback(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }, []);

  const syncNoteCount = useCallback(
    (json: string) => {
      const hasNotesNow = !isNotesEmpty(json);
      if (hasNotesNow !== noteCountedRef.current) {
        noteCountedRef.current = hasNotesNow;
        dispatchWalkthroughEvent("walkthrough.notes.changed", {
          walkthroughId,
          scope: "walkthrough",
          id: walkthroughId,
          delta: hasNotesNow ? 1 : -1,
        });
      }
    },
    [walkthroughId],
  );

  const emitSaved = useCallback(() => {
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "walkthrough",
      id: walkthroughId,
    });
  }, [walkthroughId]);

  const handleOptimistic = useCallback(
    (text: string) => {
      syncNoteCount(text);
      dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text });
    },
    [dispatch, syncNoteCount],
  );

  const saveWalkthroughNote = useCallback(
    ({ text, expectedVersion }: { text: string; expectedVersion: number }) =>
      upsertWalkthroughNotesAction({ walkthroughId, text, expectedVersion }),
    [walkthroughId],
  );

  const {
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  } = useNoteConflictResolution({
    draftStorageKey: drawerKey,
    getCurrentContent: () => contentRef.current,
    setContent,
    onOptimistic: handleOptimistic,
    onSaved: emitSaved,
    saveNote: saveWalkthroughNote,
    cancelPendingDebounce,
  });

  function handleChange(json: string) {
    syncNoteCount(json);
    setContent(json);
    const baseVersion = resolveNoteBaseVersion(
      drawerKey,
      noteVersionRef.current,
      notesLoadedRef.current,
    );
    writeDraft(
      drawerKey,
      json,
      baseVersion !== undefined ? { baseVersion } : undefined,
    );
    // Plan 03-09: cache in PinLayer state so the chevron-collapse + chevron-expand
    // cycle (which unmounts the inner TipTap editor) retains edits even before
    // the debounced save fires.
    dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
    cancelPendingDebounce();
    if (getNoteConflict(drawerKey)) return;
    debounceTimer.current = setTimeout(() => {
      void enqueueNoteSave(drawerKey, async () => {
        if (getNoteConflict(drawerKey)) return;
        const expectedVersion =
          readDraftBaseVersion(drawerKey) ??
          resolveNoteBaseVersion(
            drawerKey,
            noteVersionRef.current,
            notesLoadedRef.current,
          );
        try {
          const result = await upsertWalkthroughNotesAction({
            walkthroughId,
            text: json,
            ...(expectedVersion !== undefined ? { expectedVersion } : {}),
          });
          const outcome = applyNoteSaveResult({
            key: drawerKey,
            sentText: json,
            sentExpectedVersion: expectedVersion,
            result,
          });
          if (outcome.clearedDraft) {
            emitSaved();
          }
        } catch {
          // Keep the local draft and base version for reconnect resend.
        }
      });
    }, NOTES_DEBOUNCE_MS);
  }

  useEffect(() => () => {
    cancelPendingDebounce();
  }, [cancelPendingDebounce]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--notes-rail-width",
      open ? NOTES_RAIL_OPEN_WIDTH : NOTES_RAIL_CLOSED_WIDTH,
    );
    return () => {
      document.documentElement.style.removeProperty("--notes-rail-width");
    };
  }, [open]);

  const rail = (
    <aside
      data-testid="notes-drawer"
      data-open={open}
      className={`${DRAWER_OUTER_CLASS} ${open ? DRAWER_OPEN_CLASS : DRAWER_CLOSED_CLASS}`}
    >
      <button
        type="button"
        aria-label={open ? "Collapse notes" : "Expand notes"}
        title={open ? "Collapse notes" : "Expand notes"}
        onClick={() => dispatch({ type: "DRAWER_TOGGLED", force: !open })}
        className={DRAWER_HEAD_CLASS}
      >
        <span className={DRAWER_CLOSE_BTN_CLASS}>
          <Chevron open={open} />
        </span>
        <h2 className={DRAWER_TITLE_CLASS}>Notes</h2>
      </button>

      {open && (
        <div className={DRAWER_BODY_CLASS}>
          {conflict ? (
            <NoteConflictBanner
              conflict={conflict}
              busy={resolvingConflict}
              error={conflictActionError}
              onKeepBoth={handleKeepBoth}
              onSaveMyDraft={handleSaveMyDraft}
              onDiscardMyDraft={handleDiscardMyDraft}
            />
          ) : null}
          {/* D-14 / Phase 03.5-04: walkthrough-scoped drawer has no nodeId
              (RESEARCH §B Risk #2 / A1). Image insert is deferred — we
              omit imageUploadHandler entirely, which causes:
                - tiptap-editor.tsx to skip FileHandler registration so
                  paste/drop of images falls through (with allowBase64:false
                  in ResizableImage.configure, the editor drops them silently).
                - tiptap-toolbar.tsx to HIDE the image button (conditional
                  render, not just disabled — see PLAN-CHECK note 4).
              If walkthrough-scoped images are wanted later, that's a
              follow-up: extend pin-media.ts for walkthrough scope (rejected
              base64-inline path doesn't apply — DoS risk per Pitfall 3). */}
          <DeferredTipTapEditor
            content={content}
            placeholder="Notes for the whole walkthrough - type anything you want to remember."
            density="full"
            onChange={handleChange}
            toolbarLoadout={toolbarLoadout}
            toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
            dispatch={dispatch}
          />
        </div>
      )}
    </aside>
  );

  if (!portalTarget) return null;
  return createPortal(rail, portalTarget);
}
