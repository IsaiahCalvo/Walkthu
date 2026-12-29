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
import { TYPING_PAUSE_MS, dropTyped, sendTypedNow, sendTypedSoon } from "./typed-saves";
import {
  applyNoteSaveResult,
  getNoteConflict,
  resolveNoteBaseVersion,
} from "./note-conflict-store";
import { useNoteConflictResolution } from "./use-note-conflict-resolution";
import type { PinLayerAction } from "./pin-state";
import { savedNodeId } from "./saved-node-ids";
import { isNotesEmpty, isUnsavedNodeId } from "./smart-delete-behavior";

export const POPUP_NOTES_DEBOUNCE_MS = TYPING_PAUSE_MS;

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
    if (content === syncedSource) {
      setContent(initialContent);
      noteCountedRef.current = hasExistingNotes;
    }
  }
  const contentRef = useRef(content);
  contentRef.current = content;
  const noteVersionRef = useRef(notes?.version);
  noteVersionRef.current = notes?.version;
  const notesLoadedRef = useRef(notesLoaded);
  notesLoadedRef.current = notesLoaded;
  const [focusRequestId, setFocusRequestId] = useState(0);
  // A conflict's answer takes the place of the waiting save (typed-saves.ts).
  const cancelPendingDebounce = useCallback(() => dropTyped(notesKey), [notesKey]);

  // Closed, or on to another, before the pause was over: send what is typed.
  useEffect(() => () => sendTypedNow(notesKey), [notesKey]);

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
      dropTyped(notesKey);
      if (getNoteConflict(notesKey)) {
        return;
      }
      sendTypedSoon(notesKey, () => {
        // Its Node may have been saved since: the draft moved to the saved id.
        const savedId = savedNodeId(nodeId);
        // Not saved yet: the note goes up after its Node (confirm-placed-node).
        if (isUnsavedNodeId(savedId)) return;
        const saveKey = draftKey.node(walkthroughId, savedId, "notes");
        void enqueueNoteSave(saveKey, async () => {
          if (getNoteConflict(saveKey)) return;
          // Already sent with its Node.
          if (saveKey !== notesKey && readDraft(saveKey) !== json) return;
          const expectedVersion =
            readDraftBaseVersion(saveKey) ??
            resolveNoteBaseVersion(
              saveKey,
              noteVersionRef.current,
              notesLoadedRef.current,
            );
          try {
            const result = await upsertNodeNotesAction({
              nodeId: savedId,
              text: json,
              ...(expectedVersion !== undefined ? { expectedVersion } : {}),
            });
            const outcome = applyNoteSaveResult({
              key: saveKey,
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
      });
    },
    [
      dispatch,
      emitSaved,
      nodeId,
      notesKey,
      syncNoteCount,
      walkthroughId,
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
