"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { draftKey, readDraft } from "./pin-draft-persistence";
import { useNoteAutosave } from "./use-note-autosave";
import type { PinLayerAction } from "./pin-state";
import { isNotesEmpty } from "./smart-delete-behavior";

export const POPUP_NOTES_DEBOUNCE_MS = 750;

type NodeNotesSource = {
  text: string | null;
};

type UsePopupNotesArgs = {
  walkthroughId: string;
  nodeId: string;
  notes: NodeNotesSource | null;
  recentNoteText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
};

export function usePopupNotes({
  walkthroughId,
  nodeId,
  notes,
  recentNoteText,
  dispatch,
}: UsePopupNotesArgs) {
  const isReadonly = useIsReadonly();
  const notesKey = draftKey.node(walkthroughId, nodeId, "notes");
  const initialContent = isReadonly ? notes?.text ?? null : readDraft(notesKey) ?? recentNoteText ?? notes?.text ?? null;
  const sourceKey = `${notesKey}:${isReadonly ? "readonly" : "edit"}`;
  const noteCountedRef = useRef({ key: sourceKey, counted: !isNotesEmpty(initialContent) });
  const [focusRequestId, setFocusRequestId] = useState(0);
  const save = useCallback((json: string) => upsertNodeNotesAction({ nodeId, text: json }), [nodeId]);
  const onSaved = useCallback(() => {
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "node",
      id: nodeId,
    });
  }, [nodeId, walkthroughId]);
  const autosave = useNoteAutosave({
    key: notesKey,
    save,
    onSaved,
    debounceMs: POPUP_NOTES_DEBOUNCE_MS,
  });
  const { schedule } = autosave;
  // Initial walkthrough payloads omit note bodies. Until this document has local
  // edits, follow the full server payload instead of freezing the initial null.
  const displayedContent = autosave.content ?? initialContent;
  const hasExistingNotes = !isNotesEmpty(displayedContent);
  useEffect(() => {
    noteCountedRef.current = { key: sourceKey, counted: !isNotesEmpty(displayedContent) };
  }, [displayedContent, sourceKey]);

  const requestFocus = useCallback(() => {
    setFocusRequestId((value) => value + 1);
  }, []);

  const handleNotesChange = useCallback(
    (json: string) => {
      if (isReadonly) return;
      if (noteCountedRef.current.key !== sourceKey) {
        noteCountedRef.current = { key: sourceKey, counted: !isNotesEmpty(initialContent) };
      }
      const hasNotesNow = !isNotesEmpty(json);
      if (hasNotesNow !== noteCountedRef.current.counted) {
        noteCountedRef.current.counted = hasNotesNow;
        dispatchWalkthroughEvent("walkthrough.notes.changed", {
          walkthroughId,
          scope: "node",
          id: nodeId,
          delta: hasNotesNow ? 1 : -1,
        });
      }
      schedule(json);
      dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: nodeId, text: json });
    },
    [dispatch, initialContent, isReadonly, nodeId, schedule, sourceKey, walkthroughId],
  );

  return {
    content: displayedContent,
    focusRequestId,
    handleNotesChange,
    hasExistingNotes,
    requestFocus,
    documentId: notesKey,
    saveState: autosave.status,
    saveError: autosave.error,
    retrySave: autosave.retry,
    flushSave: autosave.flush,
  };
}
