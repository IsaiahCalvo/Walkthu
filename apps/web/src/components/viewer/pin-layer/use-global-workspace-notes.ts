"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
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
  const drawerKey = draftKey.drawer(walkthroughId);
  const [content, setContent] = useState<string | null>(() => {
    const draft = readDraft(drawerKey);
    return draft ?? recentText ?? notes?.text ?? null;
  });
  const noteCountedRef = useRef(
    !isNotesEmpty(readDraft(drawerKey) ?? recentText ?? notes?.text ?? null),
  );
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleNotesChange = useCallback(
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
      setContent(json);
      writeDraft(drawerKey, json);
      dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = deferNoteSave(
        drawerKey,
        async () => {
          const result = await upsertWalkthroughNotesAction({
            walkthroughId,
            text: json,
          });
          if (!result.ok) throw new Error("Could not save notes.");
          if (readDraft(drawerKey) === json) clearDraft(drawerKey);
        },
        GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS,
      );
    },
    [dispatch, drawerKey, walkthroughId],
  );

  useEffect(() => {
    return () => {
      if (drawerKey) void flushDeferredNoteSave(drawerKey);
    };
  }, [drawerKey]);

  return {
    content,
    handleNotesChange,
  };
}
