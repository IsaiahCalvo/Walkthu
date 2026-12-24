"use client";

import { useSyncExternalStore } from "react";
import type { NoteConflictPayload, UpsertNodeNotesResult } from "@/app/actions/node-actions";
import { NODE_NOT_FOUND_REASON } from "@/lib/node-change-conflict";
import { parseNoteContent, type TipTapDoc } from "@/lib/note-content";
import {
  clearDraft,
  readDraft,
  readDraftBaseVersion,
  writeDraftBaseVersion,
} from "./pin-draft-persistence";
import { announceNodeChangeRefused } from "./node-change-refusals";
import { UNSAVED_NODE_ID_PREFIX, isNotesEmpty } from "./smart-delete-behavior";

export type NoteConflictState = {
  key: string;
  serverText: string;
  serverVersion: number;
  serverUpdatedAt: string;
  draftText: string;
  reason: string;
};

const confirmedVersions = new Map<string, number>();
const conflicts = new Map<string, NoteConflictState>();
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeNoteConflict(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNoteConflict(key: string | null): NoteConflictState | null {
  if (!key) return null;
  return conflicts.get(key) ?? null;
}

export function useNoteConflict(key: string | null): NoteConflictState | null {
  return useSyncExternalStore(
    subscribeNoteConflict,
    () => getNoteConflict(key),
    () => null,
  );
}

export function setNoteConflict(conflict: NoteConflictState): void {
  conflicts.set(conflict.key, conflict);
  if (Number.isInteger(conflict.serverVersion) && conflict.serverVersion >= 0) {
    recordConfirmedNoteVersion(conflict.key, conflict.serverVersion);
  }
  emitChange();
}

export function clearNoteConflict(key: string): void {
  if (!conflicts.has(key)) return;
  conflicts.delete(key);
  emitChange();
}

export function recordConfirmedNoteVersion(key: string, version: number): void {
  if (!Number.isInteger(version) || version < 0) return;
  const previous = confirmedVersions.get(key);
  if (previous === undefined || version > previous) {
    confirmedVersions.set(key, version);
  }
}

export function getConfirmedNoteVersion(key: string): number | undefined {
  return confirmedVersions.get(key);
}

/**
 * Resolves the latest known server version for a note before editing begins.
 * Returns undefined when the note's server version is unknown (e.g. unit tests
 * that omit version/notesLoaded, or before the full walkthrough payload lands).
 */
export function resolveNoteBaseVersion(
  key: string,
  noteVersion: number | undefined,
  notesLoaded?: boolean,
): number | undefined {
  const confirmed = confirmedVersions.get(key);
  const validNoteVersion =
    typeof noteVersion === "number" && Number.isInteger(noteVersion) && noteVersion >= 0
      ? noteVersion
      : undefined;
  if (confirmed !== undefined && validNoteVersion !== undefined) {
    return Math.max(confirmed, validNoteVersion);
  }
  if (confirmed !== undefined) return confirmed;
  if (validNoteVersion !== undefined) return validNoteVersion;
  if (notesLoaded === true) return 0;
  return undefined;
}

/**
 * Applies the outcome of a note save (from an editor auto-save, reconnect
 * resend, or conflict resolution). Never clears a draft on refusal or conflict.
 */
export function applyNoteSaveResult(args: {
  key: string;
  sentText: string;
  sentExpectedVersion?: number;
  result: Pick<UpsertNodeNotesResult, "ok"> & {
    version?: number;
    reason?: string;
    conflict?: NoteConflictPayload;
  };
}): { saved: boolean; clearedDraft: boolean; conflicted: boolean } {
  const { key, sentText, sentExpectedVersion, result } = args;

  if (result.ok) {
    const newVersion =
      typeof result.version === "number" &&
      Number.isInteger(result.version) &&
      result.version >= 0
        ? result.version
        : undefined;
    if (newVersion !== undefined) {
      recordConfirmedNoteVersion(key, newVersion);
    }
    clearNoteConflict(key);

    if (readDraft(key) === sentText) {
      clearDraft(key);
      return { saved: true, clearedDraft: true, conflicted: false };
    }

    // User typed additional edits while this save was in flight. Advance the
    // waiting draft's base version from the version we just committed so the
    // next queued save in this same session does not conflict with itself.
    if (
      newVersion !== undefined &&
      sentExpectedVersion !== undefined &&
      readDraft(key) !== null &&
      readDraftBaseVersion(key) === sentExpectedVersion
    ) {
      writeDraftBaseVersion(key, newVersion);
    }
    return { saved: true, clearedDraft: false, conflicted: false };
  }

  if (result.conflict) {
    setNoteConflict({
      key,
      serverText: result.conflict.currentText,
      serverVersion: result.conflict.currentVersion,
      serverUpdatedAt: result.conflict.currentUpdatedAt,
      draftText: readDraft(key) ?? sentText,
      reason:
        result.reason ??
        "Notes changed in another session. Review both versions to merge.",
    });
    return { saved: false, clearedDraft: false, conflicted: true };
  }

  const node = /^walkthrough:([^:]+):node:([^:]+):notes$/.exec(key);
  // The server can't know a Node that waits to be saved: it isn't deleted, and
  // its note goes up after it.
  if (node && !node[2]!.startsWith(UNSAVED_NODE_ID_PREFIX) && result.reason === NODE_NOT_FOUND_REASON) {
    announceNodeChangeRefused({
      walkthroughId: node[1]!,
      change: { nodeId: node[2]!, fields: {} },
      reason: result.reason,
      refusal: { note: true },
    });
  }
  return { saved: false, clearedDraft: false, conflicted: false };
}

function toDocBlocks(raw: string | null | undefined): unknown[] {
  if (!raw || isNotesEmpty(raw)) return [];
  const parsed = parseNoteContent(raw) as TipTapDoc | null;
  if (!parsed || !Array.isArray(parsed.content)) return [];
  return parsed.content;
}

function isEmptyParagraphBlock(block: unknown): boolean {
  if (!block || typeof block !== "object") return false;
  const record = block as { type?: unknown; content?: unknown };
  if (record.type !== "paragraph") return false;
  if (!Array.isArray(record.content) || record.content.length === 0) return true;
  return record.content.every(
    (child) =>
      child &&
      typeof child === "object" &&
      (child as { type?: unknown }).type === "text" &&
      typeof (child as { text?: unknown }).text === "string" &&
      (child as { text: string }).text.trim().length === 0,
  );
}

/**
 * Merges a newer saved note and an offline draft into one TipTap JSON document
 * so neither session's text is lost. Shared unchanged blocks are kept once,
 * and unique blocks from the offline draft are appended after the saved note.
 */
export function mergeConflictingNoteDocs(
  serverText: string,
  draftText: string,
): string {
  const serverBlocks = toDocBlocks(serverText);
  const draftBlocks = toDocBlocks(draftText);

  if (serverBlocks.length === 0 && draftBlocks.length === 0) {
    return JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });
  }
  if (serverBlocks.length === 0) {
    return JSON.stringify({ type: "doc", content: draftBlocks });
  }
  if (draftBlocks.length === 0) {
    return JSON.stringify({ type: "doc", content: serverBlocks });
  }

  const seenServerBlocks = new Set(serverBlocks.map((block) => JSON.stringify(block)));
  const extraDraftBlocks = draftBlocks.filter((block) => {
    if (isEmptyParagraphBlock(block)) return false;
    return !seenServerBlocks.has(JSON.stringify(block));
  });

  return JSON.stringify({
    type: "doc",
    content: [...serverBlocks, ...extraDraftBlocks],
  });
}

function extractTipTapText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const record = node as { type?: unknown; text?: unknown; content?: unknown };
  if (record.type === "hardBreak") return "\n";
  if (typeof record.text === "string") return record.text;
  const children = Array.isArray(record.content) ? record.content : [];
  const parts = children.map(extractTipTapText).filter(Boolean);
  const blockTypes = new Set([
    "doc",
    "bulletList",
    "orderedList",
    "listItem",
    "taskList",
    "taskItem",
    "table",
    "tableRow",
  ]);
  return parts.join(blockTypes.has(String(record.type)) ? "\n" : "");
}

/** Readable plain-text preview for a stored TipTap JSON or plain-text note. */
export function extractNotePreviewText(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith("{")) return trimmed;
  try {
    return extractTipTapText(JSON.parse(trimmed))
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } catch {
    return trimmed;
  }
}

/** Clears in-memory version and conflict maps (used between tests). */
export function resetNoteSyncState(): void {
  confirmedVersions.clear();
  conflicts.clear();
  emitChange();
}
