"use client";

import { useState, useTransition } from "react";
import { deleteWalkthroughRecordingAction } from "@/app/actions/audio-actions";

type UseGlobalWorkspaceRecordingDeleteArgs = {
  recordingId: string | null;
  onDeleteRecording?: (recordingId: string) => void;
};

export function useGlobalWorkspaceRecordingDelete({
  recordingId,
  onDeleteRecording,
}: UseGlobalWorkspaceRecordingDeleteArgs) {
  const [, startDeleteRecording] = useTransition();
  const [confirmDeleteRecordingOpen, setConfirmDeleteRecordingOpen] = useState(false);
  const [deleteRecordingError, setDeleteRecordingError] = useState<string | null>(null);

  function confirmDeleteRecording() {
    if (!recordingId) return;
    setDeleteRecordingError(null);
    const targetId = recordingId;
    // Optimistically close the dialog and let the parent drop the row while
    // the server soft-delete finishes in the background.
    setConfirmDeleteRecordingOpen(false);
    onDeleteRecording?.(targetId);
    startDeleteRecording(async () => {
      const result = await deleteWalkthroughRecordingAction({ recordingId: targetId });
      if (!result.ok) {
        console.warn("[global-audio] delete recording failed", {
          id: targetId,
          reason: result.reason,
        });
      }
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
