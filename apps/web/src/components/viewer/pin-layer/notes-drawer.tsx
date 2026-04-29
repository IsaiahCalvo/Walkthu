"use client";

import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { upsertWalkthroughNotesAction } from "@/app/actions";
import type { NoteRecord } from "@/lib/walkthroughs";
import { clearDraft, draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { TipTapEditor } from "./tiptap-editor";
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
    if (typeof window !== "undefined") {
      console.log("[notes:drawer:init]", {
        walkthroughId,
        drawerKey,
        hasDraft: draft !== null,
        draftLen: draft?.length ?? 0,
        hasSession: sessionText !== null,
        sessionLen: sessionText?.length ?? 0,
        hasDbNotes: notes !== null,
        dbNotesLen: dbText?.length ?? 0,
        chosenSource:
          draft !== null ? "draft" : sessionText !== null ? "session" : dbText !== null ? "db" : "null",
        chosenLen: chosen?.length ?? 0,
      });
    }
    return chosen;
  });
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, startSave] = useTransition();

  function handleChange(json: string) {
    setContent(json);
    writeDraft(drawerKey, json);
    // Plan 03-09: cache in PinLayer state so the chevron-collapse + chevron-expand
    // cycle (which unmounts the inner TipTap editor) retains edits even before
    // the debounced save fires.
    dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
    console.log("[notes:drawer:change]", { drawerKey, len: json.length });
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      startSave(async () => {
        console.log("[notes:drawer:save:start]", { drawerKey, len: json.length });
        const result = await upsertWalkthroughNotesAction({ walkthroughId, text: json });
        console.log("[notes:drawer:save:result]", { drawerKey, ok: result.ok, reason: result.ok ? null : result.reason });
        if (result.ok) {
          clearDraft(drawerKey);
          console.log("[notes:drawer:draft:cleared]", { drawerKey });
          window.dispatchEvent(
            new CustomEvent("walkthrough.notes.saved", {
              detail: { walkthroughId, scope: "walkthrough", id: walkthroughId },
            })
          );
        }
      });
    }, NOTES_DEBOUNCE_MS);
  }

  useEffect(() => () => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
  }, []);

  useEffect(() => {
    setPortalTarget(document.getElementById(NOTES_RAIL_ROOT_ID));
  }, []);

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
          <TipTapEditor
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
