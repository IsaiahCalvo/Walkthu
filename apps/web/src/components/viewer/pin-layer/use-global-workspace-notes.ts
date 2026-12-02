"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
} from "react";
import { upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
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
import { useNoteConflictResolution } from "./use-note-conflict-resolution";
import type { PinLayerAction } from "./pin-state";
import { isNotesEmpty } from "./smart-delete-behavior";

export const GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS = 750;

type WalkthroughNotesSource = {
  text: string | null;
  version?: number;
};

type UseGlobalWorkspaceNotesArgs = {
  walkthroughId: string;
  notes: WalkthroughNotesSource | null;
  recentText?: string | null;
  notesLoaded?: boolean;
  dispatch: Dispatch<PinLayerAction>;
};

export function useGlobalWorkspaceNotes({
  walkthroughId,
  notes,
  recentText,
  notesLoaded,
  dispatch,
}: UseGlobalWorkspaceNotesArgs) {
  const drawerKey = draftKey.drawer(walkthroughId);
  const sourceContent = readDraft(drawerKey) ?? recentText ?? notes?.text ?? null;
  const [content, setContent] = useState<string | null>(sourceContent);
  // The saved note arrives after the rail mounts (the walkthrough loads in
  // two steps). Show it when it lands unless the person has typed since;
  // keeping the blank start let the next keystroke save over it.
  const [syncedSource, setSyncedSource] = useState<string | null>(sourceContent);
  if (sourceContent !== syncedSource) {
    setSyncedSource(sourceContent);
    if (content === syncedSource) setContent(sourceContent);
  }
  const contentRef = useRef(content);
  contentRef.current = content;
  const noteVersionRef = useRef(notes?.version);
  noteVersionRef.current = notes?.version;
  const notesLoadedRef = useRef(notesLoaded);
  notesLoadedRef.current = notesLoaded;
  const noteCountedRef = useRef(
    !isNotesEmpty(readDraft(drawerKey) ?? recentText ?? notes?.text ?? null),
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
    saveNote: saveWalkthroughNote,
    cancelPendingDebounce,
  });

  const handleNotesChange = useCallback(
    (json: string) => {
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
      dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
      cancelPendingDebounce();
      if (getNoteConflict(drawerKey)) {
        // Keep editing locally while a conflict banner is up; the user resolves
        // explicitly so a stray keystroke cannot overwrite the newer saved note.
        return;
      }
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
            applyNoteSaveResult({
              key: drawerKey,
              sentText: json,
              sentExpectedVersion: expectedVersion,
              result,
            });
          } catch {
            // Keep the local draft and base version for reconnect resend.
          }
        });
      }, GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
    },
    [cancelPendingDebounce, dispatch, drawerKey, syncNoteCount, walkthroughId],
  );

  useEffect(() => {
    return () => {
      cancelPendingDebounce();
    };
  }, [cancelPendingDebounce]);

  return {
    content,
    handleNotesChange,
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  };
}
