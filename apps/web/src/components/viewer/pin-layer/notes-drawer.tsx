"use client";

import { useEffect, useSyncExternalStore, type Dispatch } from "react";
import { createPortal } from "react-dom";
import type { NoteRecord } from "@/lib/walkthroughs";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { DeferredNotesEditor } from "../../notes/deferred-notes-editor";
import { useGlobalWorkspaceNotes } from "./use-global-workspace-notes";
import {
  DRAWER_BODY_CLASS,
  DRAWER_CLOSED_CLASS,
  DRAWER_CLOSE_BTN_CLASS,
  DRAWER_HEAD_CLASS,
  DRAWER_OPEN_CLASS,
  DRAWER_OUTER_CLASS,
  DRAWER_TITLE_CLASS,
} from "./notes-drawer-styles";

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
  /** In-session content while the database save is pending. */
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
};

export function NotesDrawer({
  walkthroughId,
  open,
  notes,
  recentText,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
}: NotesDrawerProps) {
  const { content, handleNotesChange, documentId, saveState, saveError, retrySave, flushSave } = useGlobalWorkspaceNotes({
    walkthroughId, notes, recentText, dispatch,
  });
  const portalTarget = useSyncExternalStore(
    subscribeToNotesRailRoot,
    getNotesRailRootSnapshot,
    getServerNotesRailRootSnapshot,
  );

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
        onClick={() => { if (open) void flushSave(); dispatch({ type: "DRAWER_TOGGLED", force: !open }); }}
        className={DRAWER_HEAD_CLASS}
      >
        <span className={DRAWER_CLOSE_BTN_CLASS}>
          <Chevron open={open} />
        </span>
        <h2 className={DRAWER_TITLE_CLASS}>Notes</h2>
      </button>

      {open && (
        <div className={DRAWER_BODY_CLASS}>
          <DeferredNotesEditor
            content={content}
            placeholder="Notes for the whole walkthrough - type anything you want to remember."
            density="full"
            onChange={handleNotesChange}
            documentId={documentId}
            saveState={saveState}
            saveError={saveError}
            onRetrySave={retrySave}
            onFlushSave={flushSave}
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
