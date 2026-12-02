"use client";

import { useCallback, useRef, useState } from "react";
import type { UpsertNodeNotesResult } from "@/app/actions/node-actions";
import { enqueueNoteSave } from "./note-save-queue";
import {
  applyNoteSaveResult,
  clearNoteConflict,
  mergeConflictingNoteDocs,
  recordConfirmedNoteVersion,
  useNoteConflict,
} from "./note-conflict-store";
import { clearDraft, readDraft, writeDraft } from "./pin-draft-persistence";

const CONFLICT_SAVE_FAILED_MESSAGE =
  "Couldn’t save right now. Both versions are kept — try again when online.";

type UseNoteConflictResolutionArgs = {
  draftStorageKey: string | null;
  getCurrentContent: () => string | null;
  setContent: (next: string | null) => void;
  onOptimistic: (text: string) => void;
  onSaved?: () => void;
  saveNote: (args: {
    text: string;
    expectedVersion: number;
  }) => Promise<UpsertNodeNotesResult>;
  cancelPendingDebounce: () => void;
};

export function useNoteConflictResolution({
  draftStorageKey,
  getCurrentContent,
  setContent,
  onOptimistic,
  onSaved,
  saveNote,
  cancelPendingDebounce,
}: UseNoteConflictResolutionArgs) {
  const conflict = useNoteConflict(draftStorageKey);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [conflictActionError, setConflictActionError] = useState<string | null>(null);
  const resolvingRef = useRef(false);

  const runResolutionSave = useCallback(
    (args: {
      text: string;
      expectedVersion: number;
      updateDraftBeforeSave: boolean;
    }) => {
      if (!draftStorageKey || resolvingRef.current) return;
      cancelPendingDebounce();
      resolvingRef.current = true;
      setResolvingConflict(true);
      setConflictActionError(null);

      if (args.updateDraftBeforeSave) {
        setContent(args.text);
        writeDraft(draftStorageKey, args.text, {
          baseVersion: args.expectedVersion,
          forceBaseVersion: true,
        });
        onOptimistic(args.text);
      }

      void enqueueNoteSave(draftStorageKey, async () => {
        try {
          const result = await saveNote({
            text: args.text,
            expectedVersion: args.expectedVersion,
          });
          const outcome = applyNoteSaveResult({
            key: draftStorageKey,
            sentText: args.text,
            sentExpectedVersion: args.expectedVersion,
            result,
          });
          if (outcome.saved) {
            setConflictActionError(null);
            if (outcome.clearedDraft) onSaved?.();
          } else if (!outcome.conflicted) {
            setConflictActionError(result.ok ? null : result.reason);
          }
        } catch {
          setConflictActionError(CONFLICT_SAVE_FAILED_MESSAGE);
        } finally {
          resolvingRef.current = false;
          setResolvingConflict(false);
        }
      });
    },
    [
      cancelPendingDebounce,
      draftStorageKey,
      onOptimistic,
      onSaved,
      saveNote,
      setContent,
    ],
  );

  const handleKeepBoth = useCallback(() => {
    if (!draftStorageKey || !conflict) return;
    const latestDraft =
      readDraft(draftStorageKey) ?? getCurrentContent() ?? conflict.draftText;
    const merged = mergeConflictingNoteDocs(conflict.serverText, latestDraft);
    runResolutionSave({
      text: merged,
      expectedVersion: conflict.serverVersion,
      updateDraftBeforeSave: true,
    });
  }, [conflict, draftStorageKey, getCurrentContent, runResolutionSave]);

  const handleSaveMyDraft = useCallback(() => {
    if (!draftStorageKey || !conflict) return;
    const latestDraft =
      readDraft(draftStorageKey) ?? getCurrentContent() ?? conflict.draftText;
    runResolutionSave({
      text: latestDraft,
      expectedVersion: conflict.serverVersion,
      updateDraftBeforeSave: false,
    });
  }, [conflict, draftStorageKey, getCurrentContent, runResolutionSave]);

  const handleDiscardMyDraft = useCallback(() => {
    if (!draftStorageKey || !conflict || resolvingRef.current) return;
    cancelPendingDebounce();
    clearDraft(draftStorageKey);
    recordConfirmedNoteVersion(draftStorageKey, conflict.serverVersion);
    clearNoteConflict(draftStorageKey);
    setConflictActionError(null);
    setContent(conflict.serverText);
    onOptimistic(conflict.serverText);
  }, [
    cancelPendingDebounce,
    conflict,
    draftStorageKey,
    onOptimistic,
    setContent,
  ]);

  return {
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  };
}
