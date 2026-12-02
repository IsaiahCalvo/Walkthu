"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
} from "react";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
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

export const POPUP_NOTES_DEBOUNCE_MS = 750;

type NodeNotesSource = {
  text: string | null;
  version?: number;
};

type UsePopupNotesArgs = {
  walkthroughId: string;
  nodeId: string;
  notes: NodeNotesSource | null;
  recentNoteText?: string | null;
  notesLoaded?: boolean;
  dispatch: Dispatch<PinLayerAction>;
};

export function usePopupNotes({
  walkthroughId,
  nodeId,
  notes,
  recentNoteText,
  notesLoaded,
  dispatch,
}: UsePopupNotesArgs) {
  const notesKey = draftKey.node(walkthroughId, nodeId, "notes");
  const initialContent = readDraft(notesKey) ?? recentNoteText ?? notes?.text ?? null;
  const hasExistingNotes = !isNotesEmpty(initialContent);
  const noteCountedRef = useRef(hasExistingNotes);
  const [content, setContent] = useState<string | null>(initialContent);
  // The saved note can arrive after the popup opens (the walkthrough loads
  // in two steps). Show it when it lands, unless the person has already
  // typed: the old code kept the blank start, and the next keystroke saved
  // over the note on the server.
  const [syncedSource, setSyncedSource] = useState<string | null>(initialContent);
  if (initialContent !== syncedSource) {
    setSyncedSource(initialContent);
    if (content === syncedSource) setContent(initialContent);
  }
  const contentRef = useRef(content);
  contentRef.current = content;
  const noteVersionRef = useRef(notes?.version);
  noteVersionRef.current = notes?.version;
  const notesLoadedRef = useRef(notesLoaded);
  notesLoadedRef.current = notesLoaded;
  const [focusRequestId, setFocusRequestId] = useState(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPendingDebounce = useCallback(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDebounce();
    };
  }, [cancelPendingDebounce]);

  const requestFocus = useCallback(() => {
    setFocusRequestId((value) => value + 1);
  }, []);

  const syncNoteCount = useCallback(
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
    },
    [nodeId, walkthroughId],
  );

  const handleOptimistic = useCallback(
    (text: string) => {
      syncNoteCount(text);
      dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: nodeId, text });
    },
    [dispatch, nodeId, syncNoteCount],
  );

  const emitSaved = useCallback(() => {
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "node",
      id: nodeId,
    });
  }, [nodeId, walkthroughId]);

  const saveNodeNote = useCallback(
    ({ text, expectedVersion }: { text: string; expectedVersion: number }) =>
      upsertNodeNotesAction({ nodeId, text, expectedVersion }),
    [nodeId],
  );

  const {
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  } = useNoteConflictResolution({
    draftStorageKey: notesKey,
    getCurrentContent: () => contentRef.current,
    setContent,
    onOptimistic: handleOptimistic,
    onSaved: emitSaved,
    saveNote: saveNodeNote,
    cancelPendingDebounce,
  });

  const handleNotesChange = useCallback(
    (json: string) => {
      syncNoteCount(json);
      setContent(json);
      const baseVersion = resolveNoteBaseVersion(
        notesKey,
        noteVersionRef.current,
        notesLoadedRef.current,
      );
      writeDraft(
        notesKey,
        json,
        baseVersion !== undefined ? { baseVersion } : undefined,
      );
      dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: nodeId, text: json });
      cancelPendingDebounce();
      if (getNoteConflict(notesKey)) {
        return;
      }
      debounceTimer.current = setTimeout(() => {
        void enqueueNoteSave(notesKey, async () => {
          if (getNoteConflict(notesKey)) return;
          const expectedVersion =
            readDraftBaseVersion(notesKey) ??
            resolveNoteBaseVersion(
              notesKey,
              noteVersionRef.current,
              notesLoadedRef.current,
            );
          try {
            const result = await upsertNodeNotesAction({
              nodeId,
              text: json,
              ...(expectedVersion !== undefined ? { expectedVersion } : {}),
            });
            const outcome = applyNoteSaveResult({
              key: notesKey,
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
      }, POPUP_NOTES_DEBOUNCE_MS);
    },
    [
      cancelPendingDebounce,
      dispatch,
      emitSaved,
      nodeId,
      notesKey,
      syncNoteCount,
    ],
  );

  return {
    content,
    focusRequestId,
    handleNotesChange,
    hasExistingNotes,
    requestFocus,
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  };
}
