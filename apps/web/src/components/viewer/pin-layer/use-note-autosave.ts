"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useIsReadonly } from "../viewer-mode";
import { useDevelopmentNotesSaveAdapter } from "../../dev/notes-save-adapter";
import { enqueueNoteSave } from "./note-save-queue";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { clearDraft, readDraft, writeDraft } from "./pin-draft-persistence";
import type { NotesSaveSnapshot } from "./notes-save-status";

export type NoteSaveResult = { ok: boolean; reason?: string };

export type UseNoteAutosaveArgs = {
  key: string | null;
  save: (content: string) => Promise<NoteSaveResult>;
  onSaved?: (content: string) => void;
  debounceMs?: number;
};

type PendingNote = {
  content: string;
  revision: number;
  save: UseNoteAutosaveArgs["save"];
  onSaved?: UseNoteAutosaveArgs["onSaved"];
  debounceMs: number;
  backedUp: boolean;
  previousDraft: string | null;
};

type NoteAutosave = {
  key: string;
  snapshot: NotesSaveSnapshot;
  revision: number;
  pending: PendingNote | null;
  timer: ReturnType<typeof setTimeout> | null;
  saves: Map<number, Promise<void>>;
  listeners: Set<() => void>;
  mounts: number;
  content: string | undefined;
};

type SaveCallbacks = Omit<UseNoteAutosaveArgs, "key">;
type SaveCallbacksHolder = { key: string | null; current: SaveCallbacks | null };

function updateSaveCallbacks(holder: SaveCallbacksHolder, callbacks: SaveCallbacks) {
  holder.current = callbacks;
}

const SAVED_SNAPSHOT: NotesSaveSnapshot = { status: "saved", error: null };
const autosaves = new Map<string, NoteAutosave>();

function getAutosave(key: string): NoteAutosave {
  const existing = autosaves.get(key);
  if (existing) return existing;
  const draft = readDraft(key);
  const autosave: NoteAutosave = {
    key,
    snapshot: draft === null
      ? SAVED_SNAPSHOT
      : { status: "pending", error: null, content: draft },
    revision: 0,
    pending: null,
    timer: null,
    saves: new Map(),
    listeners: new Set(),
    mounts: 0,
    content: draft ?? undefined,
  };
  autosaves.set(key, autosave);
  return autosave;
}

function publish(autosave: NoteAutosave, snapshot: NotesSaveSnapshot) {
  autosave.snapshot = { ...snapshot, content: autosave.content };
  autosave.listeners.forEach((listener) => listener());
}

function forgetSavedAutosave(autosave: NoteAutosave) {
  // Strict Mode immediately mounts again after effect cleanup. Defer eviction so
  // that replay cannot split two editor surfaces into different controllers.
  queueMicrotask(() => {
    if (autosave.mounts === 0 && autosave.listeners.size === 0 && !autosave.pending && autosave.saves.size === 0) {
      if (autosaves.get(autosave.key) === autosave) autosaves.delete(autosave.key);
    }
  });
}

function cancelTimer(autosave: NoteAutosave) {
  if (autosave.timer !== null) clearTimeout(autosave.timer);
  autosave.timer = null;
}

function flushAutosave(autosave: NoteAutosave): Promise<void> {
  cancelTimer(autosave);
  const pending = autosave.pending;
  if (!pending) return Promise.resolve();
  const existing = autosave.saves.get(pending.revision);
  if (existing) return existing;
  // Lifecycle events must not create a retry loop for an already failed save.
  if (autosave.snapshot.status === "error") return Promise.resolve();
  publish(autosave, {
    status: "saving",
    error: pending.backedUp ? null : "Local backup is unavailable; keep this page open until saved.",
  });

  const operation = enqueueNoteSave(autosave.key, async () => {
    try {
      const result = await pending.save(pending.content);
      if (result?.ok !== true) throw new Error(result?.reason || "Your changes couldn't be saved. Try again.");
      if (autosave.pending?.revision !== pending.revision) return;

      // A response for old bytes must never clear a newer local draft, including
      // a draft written by another mounted editor for this same document.
      const storedDraft = readDraft(autosave.key);
      const obsoleteBackup = !pending.backedUp && storedDraft === pending.previousDraft;
      if (storedDraft !== null && storedDraft !== pending.content && !obsoleteBackup) {
        scheduleAutosave(autosave, storedDraft, pending);
        return;
      }
      if (storedDraft === pending.content || obsoleteBackup) clearDraft(autosave.key);
      autosave.pending = null;
      publish(autosave, SAVED_SNAPSHOT);
      pending.onSaved?.(pending.content);
    } catch (error) {
      if (autosave.pending?.revision !== pending.revision) return;
      publish(autosave, {
        status: "error",
        error: (error instanceof Error ? error.message : "Your changes couldn't be saved. Try again.")
          + (pending.backedUp ? "" : " Local backup is unavailable; keep this page open until saved."),
      });
    }
  });
  autosave.saves.set(pending.revision, operation);
  void operation.then(() => {
    autosave.saves.delete(pending.revision);
    forgetSavedAutosave(autosave);
  });
  return operation;
}

function scheduleAutosave(
  autosave: NoteAutosave,
  content: string,
  { save, onSaved, debounceMs = 750 }: Omit<UseNoteAutosaveArgs, "key">,
) {
  cancelTimer(autosave);
  const previousDraft = readDraft(autosave.key);
  const backedUp = writeDraft(autosave.key, content);
  autosave.content = content;
  autosave.pending = { content, revision: ++autosave.revision, save, onSaved, debounceMs, backedUp, previousDraft };
  publish(autosave, {
    status: "pending",
    error: backedUp ? null : "Local backup is unavailable; keep this page open until saved.",
  });
  autosave.timer = setTimeout(() => {
    autosave.timer = null;
    void flushAutosave(autosave);
  }, debounceMs);
}

function mountAutosave(autosave: NoteAutosave, canFlush: () => boolean) {
  autosave.mounts += 1;
  const pageHide = () => { if (canFlush()) void flushAutosave(autosave); };
  const visibilityChange = () => {
    if (document.visibilityState === "hidden") pageHide();
  };
  window.addEventListener("pagehide", pageHide);
  document.addEventListener("visibilitychange", visibilityChange);
  return () => {
    window.removeEventListener("pagehide", pageHide);
    document.removeEventListener("visibilitychange", visibilityChange);
    autosave.mounts -= 1;
    // The action is best effort on page exit; localStorage remains the recovery
    // copy until the authenticated server action acknowledges these bytes.
    if (canFlush()) void flushAutosave(autosave);
    else if (autosave.mounts === 0) cancelTimer(autosave);
    forgetSavedAutosave(autosave);
  };
}

/** Shares the latest draft, debounce, save status, and serialized writes by document. */
export function useNoteAutosave({ key, save, onSaved, debounceMs = 750 }: UseNoteAutosaveArgs) {
  const isReadonly = useIsReadonly();
  const developmentAdapter = useDevelopmentNotesSaveAdapter();
  const effectiveSave = useCallback((content: string) => {
    return developmentAdapter && key ? developmentAdapter(key, content) : save(content);
  }, [developmentAdapter, key, save]);
  const editableKey = isReadonly ? null : key;
  const autosave = useMemo(() => editableKey ? getAutosave(editableKey) : null, [editableKey]);
  const callbacks = useMemo<SaveCallbacksHolder>(() => ({ key: autosave?.key ?? null, current: null }), [autosave]);
  const readonlyRef = useRef(isReadonly);
  useLayoutEffect(() => {
    readonlyRef.current = isReadonly;
    // A disposed native editor can emit through its old schedule callback after
    // the next document commits. Preserve that document's action callbacks while
    // sharing the current readonly guard across all callbacks from this mount.
    updateSaveCallbacks(callbacks, { save: effectiveSave, onSaved, debounceMs });
  }, [callbacks, effectiveSave, onSaved, debounceMs, isReadonly]);
  const subscribe = useCallback((listener: () => void) => {
    if (!autosave) return () => undefined;
    autosave.listeners.add(listener);
    return () => { autosave.listeners.delete(listener); };
  }, [autosave]);
  const getSnapshot = useCallback(() => autosave?.snapshot ?? SAVED_SNAPSHOT, [autosave]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => SAVED_SNAPSHOT);

  const schedule = useCallback((content: string) => {
    if (autosave && !readonlyRef.current && callbacks.current) scheduleAutosave(autosave, content, callbacks.current);
  }, [autosave, callbacks]);
  const flush = useCallback(() => autosave && !readonlyRef.current ? flushAutosave(autosave) : Promise.resolve(), [autosave]);
  const retry = useCallback(() => {
    if (!autosave?.pending || readonlyRef.current) return Promise.resolve();
    publish(autosave, { status: "pending", error: null });
    return flushAutosave(autosave);
  }, [autosave]);

  useEffect(() => autosave ? mountAutosave(autosave, () => !readonlyRef.current) : undefined, [autosave]);

  useEffect(() => {
    if (!autosave) return;
    if (autosave.pending) {
      if (autosave.snapshot.status === "pending" && autosave.timer === null && autosave.saves.size === 0) {
        scheduleAutosave(autosave, autosave.pending.content, { save: effectiveSave, onSaved, debounceMs });
      }
      return;
    }
    const draft = readDraft(autosave.key);
    if (draft !== null) scheduleAutosave(autosave, draft, { save: effectiveSave, onSaved, debounceMs });
  }, [autosave, effectiveSave, onSaved, debounceMs]);

  return { schedule, flush, retry, status: snapshot.status, error: snapshot.error, content: snapshot.content };
}

/** Save the exact node scopes before the existing page-copy action reads them. */
export async function flushPageNoteSaves(walkthroughId: string, nodeIds: readonly string[]): Promise<boolean> {
  const keys = [...new Set(nodeIds.map(nodeId => `walkthrough:${walkthroughId}:node:${nodeId}:notes`))];
  // Native keystrokes must reach autosave before its debounce is drained.
  dispatchWalkthroughEvent("walkthrough.notes.flush-requested", { keys });
  await Promise.all(keys.map(key => {
    const autosave = autosaves.get(key);
    if (!autosave) return;
    if (autosave.pending && autosave.snapshot.status === "error") publish(autosave, { status: "pending", error: null });
    return flushAutosave(autosave);
  }));
  return keys.every(key => {
    const autosave = autosaves.get(key);
    return autosave ? !autosave.pending && autosave.snapshot.status === "saved" : readDraft(key) === null;
  });
}
