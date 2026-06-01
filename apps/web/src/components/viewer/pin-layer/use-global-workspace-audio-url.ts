"use client";

import { useEffect, useState } from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";

export type GlobalWorkspaceAudioUrlState = {
  audioUrl: string | null;
  audioError: string | null;
};

export function useGlobalWorkspaceAudioUrl(
  recordingId: string | null,
  enabled = true,
): GlobalWorkspaceAudioUrlState {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !recordingId) {
      queueMicrotask(() => {
        setAudioUrl(null);
        setAudioError(null);
      });
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setAudioError(null);
    });
    void getSignedReadUrlForRecordingAction({ recordingId }).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setAudioUrl(result.signedReadUrl);
      } else {
        setAudioUrl(null);
        setAudioError(result.reason);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, recordingId]);

  return { audioUrl, audioError };
}
