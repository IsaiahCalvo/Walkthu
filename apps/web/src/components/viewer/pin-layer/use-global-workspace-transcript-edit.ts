"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeTranscriptCues, type TranscriptCue } from "@walkthrough/shared";
import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "@/app/actions/transcript-actions";
import type { TranscriptRecord } from "@/lib/walkthroughs";

export type TranscriptEditStatus = "idle" | "saved" | "saved_for_future";

const TRANSCRIPT_SAVE_NETWORK_ERROR = "Couldn't save, check your connection.";

type TranscriptDraft = {
  cues: TranscriptCue[];
  /** Keep the corrections for later recordings too. */
  forFuture: boolean;
  saving: boolean;
  error: string | null;
  canRetry: boolean;
  /** The last save never got an answer, so the next one says it is a retry. */
  retrying: boolean;
};

const NO_CUES: TranscriptCue[] = [];
const EMPTY_DRAFT: TranscriptDraft = {
  cues: NO_CUES,
  forFuture: false,
  saving: false,
  error: null,
  canRetry: false,
  retrying: false,
};

type TranscriptEditSavedPayload = {
  transcript: TranscriptRecord;
  cues: TranscriptCue[];
  text: string;
  revision: number;
  storagePath: string;
  updatedAt: string;
};

type UseGlobalWorkspaceTranscriptEditArgs = {
  walkthroughId: string;
  resetKey: string;
  visibleTranscriptRecord: TranscriptRecord | null;
  visibleTranscriptCues: TranscriptCue[];
  onTranscriptSaved: (payload: TranscriptEditSavedPayload) => void;
};

export function useGlobalWorkspaceTranscriptEdit({
  walkthroughId,
  resetKey,
  visibleTranscriptRecord,
  visibleTranscriptCues,
  onTranscriptSaved,
}: UseGlobalWorkspaceTranscriptEditArgs) {
  // One draft per transcript: the Original and the Cleaned one can both be open
  // for editing, and pressing Edit in one must not drop what was typed in the
  // other.
  const [drafts, setDrafts] = useState<Record<string, TranscriptDraft>>({});
  const [transcriptEditStatus, setTranscriptEditStatus] =
    useState<TranscriptEditStatus>("idle");
  // The save under way per transcript. A reset or Cancel takes its entry out,
  // so an answer that comes after is left alone.
  const savesRef = useRef(new Map<string, symbol>());
  const prevResetKeyRef = useRef(resetKey);

  const visibleId = visibleTranscriptRecord?.id ?? null;
  const draft = visibleId ? (drafts[visibleId] ?? null) : null;

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    savesRef.current.clear();
    queueMicrotask(() => {
      setDrafts({});
      setTranscriptEditStatus("idle");
    });
  }, [resetKey]);

  function changeDraft(id: string, change: Partial<TranscriptDraft>) {
    setDrafts((current) =>
      current[id] ? { ...current, [id]: { ...current[id], ...change } } : current,
    );
  }

  function dropDraft(id: string) {
    setDrafts((current) => {
      const { [id]: _dropped, ...rest } = current;
      return rest;
    });
  }

  function startTranscriptEdit() {
    if (!visibleTranscriptRecord || visibleTranscriptCues.length === 0) return;
    const id = visibleTranscriptRecord.id;
    savesRef.current.delete(id);
    setTranscriptEditStatus("idle");
    setDrafts((current) => ({
      ...current,
      [id]: { ...EMPTY_DRAFT, cues: visibleTranscriptCues },
    }));
  }

  function cancelTranscriptEdit() {
    if (!visibleId) return;
    savesRef.current.delete(visibleId);
    dropDraft(visibleId);
    setTranscriptEditStatus("idle");
  }

  function saveTranscriptEdit() {
    if (!visibleTranscriptRecord || !draft) return;
    const id = visibleTranscriptRecord.id;
    if (savesRef.current.has(id)) return;
    const normalized = normalizeTranscriptCues(draft.cues);
    if (normalized.length === 0) {
      changeDraft(id, { error: "Transcript cannot be blank.", canRetry: false });
      return;
    }
    const save = Symbol(id);
    const { forFuture, retrying } = draft;
    savesRef.current.set(id, save);
    changeDraft(id, { saving: true, error: null, canRetry: false });
    void (async () => {
      try {
        const action = forFuture
          ? saveTranscriptCorrectionsForFutureAction
          : updateTranscriptCuesAction;
        const result = await action({
          walkthroughId,
          transcriptId: id,
          expectedRevision: visibleTranscriptRecord.ai?.revision ?? 1,
          cues: normalized,
          ...(retrying ? { isRetry: true } : {}),
        });
        if (savesRef.current.get(id) !== save) return;
        savesRef.current.delete(id);
        if (!result.ok) {
          changeDraft(id, {
            saving: false,
            retrying: false,
            error: result.reason,
            canRetry: !("canRetry" in result) || result.canRetry !== false,
          });
          return;
        }
        onTranscriptSaved({
          transcript: visibleTranscriptRecord,
          cues: normalized,
          text: result.text,
          revision: result.revision,
          storagePath: result.storagePath,
          updatedAt: result.updatedAt,
        });
        dropDraft(id);
        setTranscriptEditStatus(forFuture ? "saved_for_future" : "saved");
      } catch {
        if (savesRef.current.get(id) !== save) return;
        savesRef.current.delete(id);
        // Keep the draft open so a network drop does not crash into the viewer error boundary.
        changeDraft(id, {
          saving: false,
          retrying: true,
          error: TRANSCRIPT_SAVE_NETWORK_ERROR,
          canRetry: true,
        });
      }
    })();
  }

  return {
    editableCues: draft?.cues ?? NO_CUES,
    editingTranscriptId: draft ? visibleId : null,
    saveCorrectionsForFuture: draft?.forFuture ?? false,
    savingTranscript: draft?.saving ?? false,
    transcriptEditCanRetry: draft?.canRetry ?? false,
    transcriptEditError: draft?.error ?? null,
    transcriptEditStatus,
    onCancelTranscriptEdit: cancelTranscriptEdit,
    onSaveTranscriptEdit: saveTranscriptEdit,
    onSaveCorrectionsForFutureChange: () => {
      if (visibleTranscriptRecord?.kind !== "cleaned" || !draft) return;
      changeDraft(visibleTranscriptRecord.id, { forFuture: !draft.forFuture });
    },
    onStartTranscriptEdit: startTranscriptEdit,
    onTranscriptCuesChange: (next: TranscriptCue[]) => {
      if (visibleId) changeDraft(visibleId, { cues: next });
      setTranscriptEditStatus("idle");
    },
  };
}
