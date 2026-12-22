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
  // Kept with the recording it is for: paging to another one must not leave
  // the last one's audio playing under the new title while the link loads.
  const [answer, setAnswer] = useState<{
    recordingId: string;
    audioUrl: string | null;
    audioError: string | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !recordingId) return;
    let cancelled = false;
    void getSignedReadUrlForRecordingAction({ recordingId }).then((result) => {
      if (cancelled) return;
      setAnswer(
        result.ok
          ? { recordingId, audioUrl: result.signedReadUrl, audioError: null }
          : { recordingId, audioUrl: null, audioError: result.reason },
      );
    }).catch(() => {
      // A thrown action (server error, lost connection) must say so, not
      // leave the tab claiming there is no audio.
      if (cancelled) return;
      setAnswer({
        recordingId,
        audioUrl: null,
        audioError: "Couldn\u2019t load this recording. Check your connection and try again.",
      });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, recordingId]);

  const current = enabled && answer?.recordingId === recordingId ? answer : null;
  return { audioUrl: current?.audioUrl ?? null, audioError: current?.audioError ?? null };
}
