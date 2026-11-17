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
    }).catch(() => {
      // A thrown action (server error, lost connection) must say so, not
      // leave the tab claiming there is no audio.
      if (cancelled) return;
      setAudioUrl(null);
      setAudioError("Couldn\u2019t load this recording. Check your connection and try again.");
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, recordingId]);

  return { audioUrl, audioError };
}
