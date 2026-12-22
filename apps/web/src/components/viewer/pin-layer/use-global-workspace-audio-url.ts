"use client";

import { useEffect, useState } from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import {
  PENDING_RECORDING_UPLOADED_EVENT,
  type PendingRecordingUploadedDetail,
} from "@/lib/pending-recording-events";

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
  const [uploads, setUploads] = useState(0);

  // A take kept on this device (cut off by a reload, or made with no
  // connection) uploads after its row shows: ask for its audio again then.
  useEffect(() => {
    if (!enabled || !recordingId) return;
    const onUploaded = (event: Event) => {
      const uploaded = (event as CustomEvent<PendingRecordingUploadedDetail>).detail?.recordingId;
      if (uploaded === recordingId) setUploads((count) => count + 1);
    };
    window.addEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
    return () => window.removeEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
  }, [enabled, recordingId]);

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
  }, [enabled, recordingId, uploads]);

  const current = enabled && answer?.recordingId === recordingId ? answer : null;
  return { audioUrl: current?.audioUrl ?? null, audioError: current?.audioError ?? null };
}
