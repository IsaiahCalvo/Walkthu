import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordingDevice } from "@/lib/recording-device";
import { isWebFeatureOn } from "@/lib/release-channel";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";

function mergeRecordingsById(
  initialRecordings: AudioRecordingRecord[],
  sessionRecordings: AudioRecordingRecord[],
  deletedRecordingIds: Set<string>,
) {
  const byId = new Map<string, AudioRecordingRecord>();
  for (const recording of [...initialRecordings, ...sessionRecordings]) {
    if (!deletedRecordingIds.has(recording.id)) {
      byId.set(recording.id, recording);
    }
  }
  return [...byId.values()];
}

function latestCompletedRecordingFrom(input: {
  initialLatestCompletedRecording: AudioRecordingRecord | null;
  completedRecordingsThisSession: AudioRecordingRecord[];
  deletedRecordingIds: Set<string>;
}) {
  const candidates: AudioRecordingRecord[] = [
    ...(input.initialLatestCompletedRecording &&
    !input.deletedRecordingIds.has(input.initialLatestCompletedRecording.id)
      ? [input.initialLatestCompletedRecording]
      : []),
    ...input.completedRecordingsThisSession.filter(
      (recording) => !input.deletedRecordingIds.has(recording.id),
    ),
  ];
  return candidates.reduce((latest, recording) => {
    if (
      !latest ||
      (recording.ended_at && recording.ended_at > (latest.ended_at ?? ""))
    ) {
      return recording;
    }
    return latest;
  }, null as AudioRecordingRecord | null);
}

export function useViewerAudioSession({
  walkthroughId,
  initialActiveRecording,
  initialAudioRecordings,
  initialLatestCompletedRecording,
}: {
  walkthroughId: string;
  initialActiveRecording: AudioRecordingRecord | null;
  initialAudioRecordings: AudioRecordingRecord[];
  initialLatestCompletedRecording: AudioRecordingRecord | null;
}) {
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(
    initialActiveRecording?.id ?? null,
  );
  const [activeRecordingPausedAt, setActiveRecordingPausedAt] = useState<
    string | null
  >(initialActiveRecording?.paused_at ?? null);
  // When a recording started on this screen; see live-take-clock for its time.
  const [activeStartedAt, setActiveStartedAt] = useState<string | null>(null);
  const changeActiveRecordingId = useCallback((recordingId: string | null) => {
    setActiveRecordingId(recordingId);
    setActiveStartedAt(recordingId === null ? null : new Date().toISOString());
  }, []);
  const activeRecordingIdAtLoad = useRef(initialActiveRecording?.id ?? null);
  // Several devices on one walk (flag multi-device-recording): a
  // recording another device is making is not this device's to pause or
  // stop. The top bar shows it as "Recording on <device>" instead. Only
  // decided when the server knew the device (the field is present).
  useEffect(() => {
    if (!initialActiveRecording || !("device_id" in initialActiveRecording)) return;
    if (!isWebFeatureOn("multi-device-recording")) return;
    if (initialActiveRecording.device_id === recordingDevice().id) return;
    if (activeRecordingIdAtLoad.current !== initialActiveRecording.id) return;
    activeRecordingIdAtLoad.current = null;
    setActiveRecordingId((current) =>
      current === initialActiveRecording.id ? null : current,
    );
    setActiveRecordingPausedAt(null);
  }, [initialActiveRecording]);

  const [completedRecordingsThisSession, setCompletedRecordingsThisSession] =
    useState<AudioRecordingRecord[]>([]);
  const [deletedRecordingIds, setDeletedRecordingIds] = useState<Set<string>>(
    () => new Set(),
  );

  const mergedAudioRecordings = useMemo(
    () =>
      mergeRecordingsById(
        initialAudioRecordings,
        completedRecordingsThisSession,
        deletedRecordingIds,
      ),
    [initialAudioRecordings, completedRecordingsThisSession, deletedRecordingIds],
  );

  const latestCompletedRecording = useMemo(
    () =>
      latestCompletedRecordingFrom({
        initialLatestCompletedRecording,
        completedRecordingsThisSession,
        deletedRecordingIds,
      }),
    [
      initialLatestCompletedRecording,
      completedRecordingsThisSession,
      deletedRecordingIds,
    ],
  );

  const activeRecordingForUi =
    activeRecordingId === null
      ? null
      : {
          // Only the recording that is live now: a walk opened during an
          // older one kept that one's id and start here.
          ...(initialActiveRecording?.id === activeRecordingId
            ? initialActiveRecording
            : {
                id: activeRecordingId,
                duration_ms: null,
                storage_path: null,
                started_at: activeStartedAt ?? "",
                ended_at: null,
                paused_duration_ms: 0,
              }),
          paused_at: activeRecordingPausedAt,
        };

  const handleActiveRecordingPausedChange = useCallback((paused: boolean) => {
    setActiveRecordingPausedAt(paused ? new Date().toISOString() : null);
  }, []);

  const handleRecordingCompleted = useCallback(
    (recording: AudioRecordingRecord) => {
      setCompletedRecordingsThisSession((prev) => {
        if (prev.some((item) => item.id === recording.id)) return prev;
        return [...prev, recording];
      });
      dispatchWalkthroughEvent("walkthrough.recording.completed", {
        walkthroughId,
        recordingId: recording.id,
        durationMs: recording.duration_ms,
      });
    },
    [walkthroughId],
  );

  const handleDeleteRecording = useCallback(
    (recordingId: string) => {
      setDeletedRecordingIds((prev) => {
        if (prev.has(recordingId)) return prev;
        const next = new Set(prev);
        next.add(recordingId);
        return next;
      });
      if (recordingId === activeRecordingId) {
        setActiveRecordingId(null);
        setActiveRecordingPausedAt(null);
      }
    },
    [activeRecordingId],
  );

  // Undo of a recording delete (KAL-387): show it again right away. A walk
  // opened while it was deleted never loaded it, so its row comes along.
  const handleRestoreRecording = useCallback((recordingId: string, recording?: AudioRecordingRecord | null) => {
    setDeletedRecordingIds((prev) => {
      if (!prev.has(recordingId)) return prev;
      const next = new Set(prev);
      next.delete(recordingId);
      return next;
    });
    if (recording && !initialAudioRecordings.some((item) => item.id === recordingId)) {
      setCompletedRecordingsThisSession((prev) =>
        prev.some((item) => item.id === recordingId) ? prev : [...prev, recording],
      );
    }
  }, [initialAudioRecordings]);

  return {
    activeRecordingId,
    activeRecordingPausedAt,
    activeRecordingForUi,
    hasActiveRecording: activeRecordingId !== null,
    mergedAudioRecordings,
    latestCompletedRecording,
    setActiveRecordingId: changeActiveRecordingId,
    handleActiveRecordingPausedChange,
    handleRecordingCompleted,
    handleDeleteRecording,
    handleRestoreRecording,
  };
}
