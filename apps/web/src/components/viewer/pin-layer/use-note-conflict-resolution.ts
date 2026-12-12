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
  // Busy and error state belong to the note they were raised for: the side
  // panel keeps this hook mounted while it moves to another Node.
  const [resolvingKeys, setResolvingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [actionErrors, setActionErrors] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const resolvingKeysRef = useRef(new Set<string>());
  const resolvingConflict =
    draftStorageKey !== null && resolvingKeys.has(draftStorageKey);
  const conflictActionError =
    draftStorageKey !== null ? (actionErrors.get(draftStorageKey) ?? null) : null;

  const setConflictActionError = useCallback(
    (key: string, message: string | null) => {
      setActionErrors((current) => {
        if (message !== null) {
          const next = new Map(current);
          next.set(key, message);
          return next;
        }
        if (!current.has(key)) return current;
        const next = new Map(current);
        next.delete(key);
        return next;
      });
    },
    [],
  );

  const setResolving = useCallback((key: string, resolving: boolean) => {
    if (resolving) resolvingKeysRef.current.add(key);
    else resolvingKeysRef.current.delete(key);
    setResolvingKeys(new Set(resolvingKeysRef.current));
  }, []);

  const runResolutionSave = useCallback(
    (args: {
      text: string;
      expectedVersion: number;
      updateDraftBeforeSave: boolean;
    }) => {
      if (!draftStorageKey || resolvingKeysRef.current.has(draftStorageKey)) return;
      const key = draftStorageKey;
      cancelPendingDebounce();
      setResolving(key, true);
      setConflictActionError(key, null);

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
            setConflictActionError(key, null);
            if (outcome.clearedDraft) onSaved?.();
          } else if (!outcome.conflicted) {
            setConflictActionError(key, result.ok ? null : result.reason);
          }
        } catch {
          setConflictActionError(key, CONFLICT_SAVE_FAILED_MESSAGE);
        } finally {
          setResolving(key, false);
        }
      });
    },
    [
      cancelPendingDebounce,
      draftStorageKey,
      onOptimistic,
      onSaved,
      saveNote,
      setConflictActionError,
      setContent,
      setResolving,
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
    if (!draftStorageKey || !conflict || resolvingKeysRef.current.has(draftStorageKey)) return;
    cancelPendingDebounce();
    clearDraft(draftStorageKey);
    recordConfirmedNoteVersion(draftStorageKey, conflict.serverVersion);
    clearNoteConflict(draftStorageKey);
    setConflictActionError(draftStorageKey, null);
    setContent(conflict.serverText);
    onOptimistic(conflict.serverText);
  }, [
    cancelPendingDebounce,
    conflict,
    draftStorageKey,
    onOptimistic,
    setConflictActionError,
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
