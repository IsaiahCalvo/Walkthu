"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  clearDraft,
  draftKey,
  readDraft,
  writeDraft,
} from "./pin-draft-persistence";
import { deferNoteSave, flushDeferredNoteSave } from "./note-save-queue";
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
  const notesKey = draftKey.node(walkthroughId, nodeId, "notes");
  const initialContent =
    readDraft(notesKey) ?? recentNoteText ?? notes?.text ?? null;
  const hasExistingNotes = !isNotesEmpty(initialContent);
  const noteCountedRef = useRef(hasExistingNotes);
  const [content, setContent] = useState<string | null>(initialContent);
  const [focusRequestId, setFocusRequestId] = useState(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (notesKey) void flushDeferredNoteSave(notesKey);
    };
  }, [notesKey]);

  const requestFocus = useCallback(() => {
    setFocusRequestId((value) => value + 1);
  }, []);

  const handleNotesChange = useCallback(
    (json: string) => {
      const hasNotesNow = !isNotesEmpty(json);
      if (hasNotesNow !== noteCountedRef.current) {
        noteCountedRef.current = hasNotesNow;
        dispatchWalkthroughEvent("walkthrough.notes.changed", {
          walkthroughId,
          scope: "node",
          id: nodeId,
          delta: hasNotesNow ? 1 : -1,
        });
      }
      setContent(json);
      writeDraft(notesKey, json);
      dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: nodeId, text: json });
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = deferNoteSave(
        notesKey,
        async () => {
          const result = await upsertNodeNotesAction({ nodeId, text: json });
          if (!result.ok) throw new Error("Could not save notes.");
          if (readDraft(notesKey) === json) {
            clearDraft(notesKey);
            dispatchWalkthroughEvent("walkthrough.notes.saved", {
              walkthroughId,
              scope: "node",
              id: nodeId,
            });
          }
        },
        POPUP_NOTES_DEBOUNCE_MS,
      );
    },
    [dispatch, nodeId, notesKey, walkthroughId],
  );

  return {
    content,
    focusRequestId,
    handleNotesChange,
    hasExistingNotes,
    requestFocus,
  };
}
