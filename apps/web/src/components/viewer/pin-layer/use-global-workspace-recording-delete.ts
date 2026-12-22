"use client";

import { useState, useTransition } from "react";
import type { RecordingDeletionMode } from "@walkthrough/shared";
import { deleteWalkthroughRecordingAction } from "@/app/actions/audio-actions";
import { orUnreachable } from "@/lib/server-reach";

type UseGlobalWorkspaceRecordingDeleteArgs = {
  recordingId: string | null;
  onDeleteRecording?: (recordingId: string) => void;
  /** Runs once the server has the delete, so the "Recently deleted" list can refresh. */
  onDeleted?: () => void;
};

export function useGlobalWorkspaceRecordingDelete({
  recordingId,
  onDeleteRecording,
  onDeleted,
}: UseGlobalWorkspaceRecordingDeleteArgs) {
  const [, startDeleteRecording] = useTransition();
  const [confirmDeleteRecordingOpen, setConfirmDeleteRecordingOpen] = useState(false);
  const [deleteRecordingError, setDeleteRecordingError] = useState<string | null>(null);

  function confirmDeleteRecording(mode: RecordingDeletionMode) {
    if (!recordingId) return;
    setDeleteRecordingError(null);
    const targetId = recordingId;
    // Optimistically close the dialog and let the parent drop the row while
    // the server soft-delete finishes in the background.
    setConfirmDeleteRecordingOpen(false);
    onDeleteRecording?.(targetId);
    startDeleteRecording(async () => {
      const result = await orUnreachable(deleteWalkthroughRecordingAction({
        recordingId: targetId,
        mode,
      }));
      if (!result.ok) {
        console.warn("[global-audio] delete recording failed", {
          id: targetId,
          reason: result.reason,
        });
        setDeleteRecordingError(result.reason);
        return;
      }
      onDeleted?.();
    });
  }

  return {
    confirmDeleteRecordingOpen,
    deleteRecordingError,
    onCancelDeleteRecording: () => setConfirmDeleteRecordingOpen(false),
    onConfirmDeleteRecording: confirmDeleteRecording,
    onDeleteRecordingRequest: () => {
      setDeleteRecordingError(null);
      setConfirmDeleteRecordingOpen(true);
    },
  };
}
