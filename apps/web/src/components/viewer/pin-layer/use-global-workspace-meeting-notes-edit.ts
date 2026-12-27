"use client";

import { useEffect, useRef, useState } from "react";
import type { MeetingDocumentJson } from "@walkthrough/shared";
import { updateMeetingNotesDocumentAction } from "@/app/actions/transcript-actions";
import type { TranscriptInsightRecord } from "@/lib/walkthroughs";

export type MeetingNotesSaveStatus = "idle" | "saved";

const MEETING_NOTES_SAVE_NETWORK_ERROR =
  "Couldn't save, check your connection.";

type UseGlobalWorkspaceMeetingNotesEditArgs = {
  walkthroughId: string;
  selectedInsight: TranscriptInsightRecord | null;
  meetingDocumentJson: MeetingDocumentJson;
  onMeetingNotesSaved: (
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
    updatedAt?: string,
  ) => void;
  onSavedRefresh?: () => void;
};

export function useGlobalWorkspaceMeetingNotesEdit({
  walkthroughId,
  selectedInsight,
  meetingDocumentJson,
  onMeetingNotesSaved,
  onSavedRefresh,
}: UseGlobalWorkspaceMeetingNotesEditArgs) {
  const [editingMeetingNotes, setEditingMeetingNotes] = useState(false);
  const [meetingNotesDraft, setMeetingNotesDraft] = useState<string | null>(
    null,
  );
  const [meetingNotesError, setMeetingNotesError] = useState<string | null>(
    null,
  );
  const [meetingNotesCanRetry, setMeetingNotesCanRetry] = useState(false);
  const [meetingNotesSaveStatus, setMeetingNotesSaveStatus] =
    useState<MeetingNotesSaveStatus>("idle");
  const [savingMeetingNotes, setSavingMeetingNotes] = useState(false);

  const savingRef = useRef(false);
  const saveGenerationRef = useRef(0);
  const retryingFailedSaveRef = useRef(false);
  const lastFailedDraftRef = useRef<string | null>(null);
  const editingBaseUpdatedAtRef = useRef<string | undefined>(undefined);
  const currentInsightId = selectedInsight?.id ?? null;
  const prevInsightIdRef = useRef<string | null>(currentInsightId);

  useEffect(() => {
    if (prevInsightIdRef.current === currentInsightId) return;
    prevInsightIdRef.current = currentInsightId;
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    lastFailedDraftRef.current = null;
    editingBaseUpdatedAtRef.current = undefined;
    queueMicrotask(() => {
      setEditingMeetingNotes(false);
      setMeetingNotesDraft(null);
      setMeetingNotesError(null);
      setMeetingNotesCanRetry(false);
      setMeetingNotesSaveStatus("idle");
      setSavingMeetingNotes(false);
    });
  }, [currentInsightId]);

  function startMeetingNotesEdit() {
    if (!selectedInsight) return;
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    lastFailedDraftRef.current = null;
    editingBaseUpdatedAtRef.current = selectedInsight.updated_at;
    setSavingMeetingNotes(false);
    setMeetingNotesDraft(JSON.stringify(meetingDocumentJson));
    setMeetingNotesError(null);
    setMeetingNotesCanRetry(false);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(true);
  }

  function cancelMeetingNotesEdit() {
    saveGenerationRef.current += 1;
    savingRef.current = false;
    retryingFailedSaveRef.current = false;
    lastFailedDraftRef.current = null;
    editingBaseUpdatedAtRef.current = undefined;
    setSavingMeetingNotes(false);
    setMeetingNotesDraft(null);
    setMeetingNotesError(null);
    setMeetingNotesCanRetry(false);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(false);
  }

  function changeMeetingNotesDraft(nextJson: string) {
    setMeetingNotesDraft(nextJson);
    setMeetingNotesSaveStatus("idle");
  }

  function saveMeetingNotesEdit() {
    if (
      savingRef.current ||
      !selectedInsight ||
      !editingMeetingNotes ||
      !meetingNotesDraft
    ) {
      return;
    }

    let parsed: MeetingDocumentJson;
    try {
      const raw = JSON.parse(meetingNotesDraft) as unknown;
      if (
        !raw ||
        typeof raw !== "object" ||
        (raw as Record<string, unknown>).type !== "doc" ||
        !Array.isArray((raw as Record<string, unknown>).content)
      ) {
        setMeetingNotesError("This Summary couldn’t be read. Refresh and try again.");
        setMeetingNotesCanRetry(false);
        return;
      }
      parsed = raw as MeetingDocumentJson;
    } catch {
      setMeetingNotesError("This Summary couldn’t be read. Refresh and try again.");
      setMeetingNotesCanRetry(false);
      return;
    }

    const generation = saveGenerationRef.current;
    const targetInsight = selectedInsight;
    const targetDraft = meetingNotesDraft;
    const expectedUpdatedAt =
      typeof editingBaseUpdatedAtRef.current === "string" &&
      editingBaseUpdatedAtRef.current.trim().length > 0
        ? editingBaseUpdatedAtRef.current.trim()
        : undefined;
    const isRetry =
      retryingFailedSaveRef.current &&
      lastFailedDraftRef.current === targetDraft;

    savingRef.current = true;
    setSavingMeetingNotes(true);
    setMeetingNotesError(null);
    setMeetingNotesCanRetry(false);

    void (async () => {
      try {
        const result = await updateMeetingNotesDocumentAction({
          walkthroughId,
          insightId: targetInsight.id,
          documentJson: parsed,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
          ...(isRetry ? { isRetry: true } : {}),
        });
        if (saveGenerationRef.current !== generation) {
          return;
        }
        savingRef.current = false;
        setSavingMeetingNotes(false);

        if (!result.ok) {
          if (result.conflict) {
            retryingFailedSaveRef.current = false;
            lastFailedDraftRef.current = null;
            setMeetingNotesError(result.reason);
            setMeetingNotesCanRetry(false);
          } else {
            retryingFailedSaveRef.current = true;
            lastFailedDraftRef.current = targetDraft;
            setMeetingNotesError(result.reason);
            setMeetingNotesCanRetry(true);
          }
          return;
        }

        retryingFailedSaveRef.current = false;
        lastFailedDraftRef.current = null;
        editingBaseUpdatedAtRef.current = result.updatedAt;
        onMeetingNotesSaved(targetInsight, result.documentJson, result.updatedAt);
        setMeetingNotesDraft(null);
        setMeetingNotesError(null);
        setMeetingNotesCanRetry(false);
        setMeetingNotesSaveStatus("saved");
        setEditingMeetingNotes(false);
        onSavedRefresh?.();
      } catch {
        if (saveGenerationRef.current !== generation) {
          return;
        }
        savingRef.current = false;
        setSavingMeetingNotes(false);
        retryingFailedSaveRef.current = true;
        lastFailedDraftRef.current = targetDraft;
        // Keep the draft open so a network drop does not crash into the viewer error boundary.
        setMeetingNotesError(MEETING_NOTES_SAVE_NETWORK_ERROR);
        setMeetingNotesCanRetry(true);
      }
    })();
  }

  return {
    editingMeetingNotes,
    meetingNotesDraft,
    meetingNotesError,
    meetingNotesCanRetry,
    meetingNotesSaveStatus,
    savingMeetingNotes,
    onStartMeetingNotesEdit: startMeetingNotesEdit,
    onCancelMeetingNotesEdit: cancelMeetingNotesEdit,
    onMeetingNotesDraftChange: changeMeetingNotesDraft,
    onSaveMeetingNotesEdit: saveMeetingNotesEdit,
  };
}
