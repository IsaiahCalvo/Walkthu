"use client";

import { useEffect, useRef, useState } from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import {
  PENDING_RECORDING_UPLOADED_EVENT,
  type PendingRecordingUploadedDetail,
} from "@/lib/pending-recording-events";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";

// A link lasts 15 minutes. One this young is kept when the Audio panel opens
// again: a new one is a new file to the browser, so the sound stopped to load.
const KEEP_LINK_MS = 5 * 60_000;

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
  const goodLink = useRef<{ recordingId: string; uploads: number; at: number } | null>(null);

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
    const kept = goodLink.current;
    if (
      kept?.recordingId === recordingId &&
      kept.uploads === uploads &&
      Date.now() - kept.at < KEEP_LINK_MS
    ) return;
    let cancelled = false;
    void getSignedReadUrlForRecordingAction({ recordingId }).then((result) => {
      if (cancelled) return;
      goodLink.current = result.ok ? { recordingId, uploads, at: Date.now() } : null;
      setAnswer(
        result.ok
          ? { recordingId, audioUrl: result.signedReadUrl, audioError: null }
          : { recordingId, audioUrl: null, audioError: result.reason },
      );
    }).catch((caught) => {
      // A thrown action (server error, lost connection) must say so, not
      // leave the tab claiming there is no audio.
      if (cancelled) return;
      goodLink.current = null;
      setAnswer({
        recordingId,
        audioUrl: null,
        audioError: unplannedFailureWords("Couldn’t load this recording", caught),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, recordingId, uploads]);

  const current = enabled && answer?.recordingId === recordingId ? answer : null;
  return { audioUrl: current?.audioUrl ?? null, audioError: current?.audioError ?? null };
}
