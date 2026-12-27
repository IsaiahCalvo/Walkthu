"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  listDeletedWalkthroughRecordingsAction,
  restoreWalkthroughRecordingAction,
} from "@/app/actions/recording-deletion-actions";
import { orUnreachable } from "@/lib/server-reach";
import type { DeletedRecording } from "@/lib/deleted-recordings";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";

const EMPTY_DELETED: DeletedRecording[] = [];

/**
 * Loads the walkthrough's deleted recordings for the "Recently deleted" list
 * and for the "Source audio deleted" marker on kept transcripts (KAL-387).
 */
export function useGlobalWorkspaceDeletedRecordings({
  enabled,
  walkthroughId,
  onRestored,
}: {
  enabled: boolean;
  walkthroughId: string;
  onRestored?: (recordingId: string, recording: AudioRecordingRecord | null) => void;
}) {
  const [deleted, setDeleted] = useState<DeletedRecording[]>(EMPTY_DELETED);
  const [version, setVersion] = useState(0);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [, startRestore] = useTransition();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void listDeletedWalkthroughRecordingsAction({ walkthroughId })
      .then((result) => {
        if (!cancelled && result.ok) setDeleted(result.recordings);
      })
      .catch(() => {
        // The list is a convenience; the audio tab works without it.
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, walkthroughId, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const restore = useCallback(
    (recordingId: string) => {
      setRestoreError(null);
      setRestoringId(recordingId);
      startRestore(async () => {
        const result = await orUnreachable(restoreWalkthroughRecordingAction({
          walkthroughId,
          recordingId,
        }));
        setRestoringId(null);
        if (!result.ok) {
          setRestoreError(result.reason);
          reload();
          return;
        }
        setDeleted((prev) => prev.filter((item) => item.recordingId !== recordingId));
        onRestored?.(recordingId, result.recording ?? null);
        reload();
      });
    },
    [onRestored, reload, walkthroughId],
  );

  // Audio-only deletes keep their transcript and summary, so they stay in the
  // recording pager without audio.
  const sourceDeletedRecordings = useMemo(
    () => deleted.filter((item) => item.mode === "audio_only").map(toPagerRecording),
    [deleted],
  );

  return {
    deletedRecordings: enabled ? deleted : EMPTY_DELETED,
    sourceDeletedRecordings: enabled ? sourceDeletedRecordings : [],
    restoringId,
    restoreError,
    reloadDeletedRecordings: reload,
    restoreRecording: restore,
  };
}

function toPagerRecording(item: DeletedRecording): AudioRecordingRecord {
  return {
    id: item.recordingId,
    duration_ms: item.durationMs,
    storage_path: null,
    started_at: item.startedAt ?? item.deletedAt,
    // A deleted recording is finished by definition; the pager lists only
    // ended recordings.
    ended_at: item.deletedAt,
    paused_at: null,
    paused_duration_ms: 0,
  };
}
