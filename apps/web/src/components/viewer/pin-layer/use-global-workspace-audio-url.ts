"use client";

import { useEffect, useState } from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import { useDevelopmentRecordingUrlAdapter } from "../../dev/recording-url-adapter";

export type GlobalWorkspaceAudioUrlState = {
  audioUrl: string | null;
  audioError: string | null;
};

export function useGlobalWorkspaceAudioUrl(
  recordingId: string | null,
  enabled = true,
): GlobalWorkspaceAudioUrlState {
  const developmentResolver = useDevelopmentRecordingUrlAdapter();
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
    const request = developmentResolver
      ? developmentResolver(recordingId)
      : getSignedReadUrlForRecordingAction({ recordingId });
    void request.then((result) => {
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
  }, [developmentResolver, enabled, recordingId]);

  return { audioUrl, audioError };
}
