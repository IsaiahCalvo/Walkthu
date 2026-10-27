"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
} from "react";
import { upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { draftKey, readDraft } from "./pin-draft-persistence";
import { useNoteAutosave } from "./use-note-autosave";
import type { PinLayerAction } from "./pin-state";
import { isNotesEmpty } from "./smart-delete-behavior";

export const GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS = 750;

type WalkthroughNotesSource = {
  text: string | null;
};

type UseGlobalWorkspaceNotesArgs = {
  walkthroughId: string;
  notes: WalkthroughNotesSource | null;
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
};

export function useGlobalWorkspaceNotes({
  walkthroughId,
  notes,
  recentText,
  dispatch,
}: UseGlobalWorkspaceNotesArgs) {
  const isReadonly = useIsReadonly();
  const drawerKey = draftKey.drawer(walkthroughId);
  const initialContent = isReadonly ? notes?.text ?? null : readDraft(drawerKey) ?? recentText ?? notes?.text ?? null;
  const sourceKey = `${drawerKey}:${isReadonly ? "readonly" : "edit"}`;
  const noteCountedRef = useRef({ key: sourceKey, counted: !isNotesEmpty(initialContent) });
  const save = useCallback((json: string) => upsertWalkthroughNotesAction({
    walkthroughId,
    text: json,
  }), [walkthroughId]);
  const onSaved = useCallback(() => {
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "walkthrough",
      id: walkthroughId,
    });
  }, [walkthroughId]);
  const autosave = useNoteAutosave({
    key: drawerKey,
    save,
    onSaved,
    debounceMs: GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS,
  });
  const { schedule } = autosave;
  // Initial walkthrough payloads omit note bodies. Until this document has local
  // edits, follow the full server payload instead of freezing the initial null.
  const displayedContent = autosave.content ?? initialContent;
  useEffect(() => {
    noteCountedRef.current = { key: sourceKey, counted: !isNotesEmpty(displayedContent) };
  }, [displayedContent, sourceKey]);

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
          scope: "walkthrough",
          id: walkthroughId,
          delta: hasNotesNow ? 1 : -1,
        });
      }
      schedule(json);
      dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
    },
    [dispatch, initialContent, isReadonly, schedule, sourceKey, walkthroughId],
  );

  return {
    content: displayedContent,
    handleNotesChange,
    documentId: drawerKey,
    saveState: autosave.status,
    saveError: autosave.error,
    retrySave: autosave.retry,
    flushSave: autosave.flush,
  };
}
