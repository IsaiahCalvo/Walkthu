"use client";

// Start, Pause and End inside Walkthru's phone app (KAL-966 phase B): the same
// controls as RecordingToggle, but the phone records, so a take keeps going
// with the screen off. The phone keeps the take and uploads it; it shows in
// Audio once it lands. Older builds of the phone app have no pause.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RECORDING_BITS_PER_SECOND, recordingRoom } from "@walkthrough/shared";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useNativeShellRecording } from "@/lib/native-shell-recording";
import { createClient } from "@/utils/supabase/client";
import type { AudioRecordingRecord } from "@/lib/walkthrough-read-model/types";
import { RecordingNote, RecordingToggleView } from "./recording-toggle-view";
import { RecordingDockControl } from "./recording-dock-control";
import { usePhoneDockRecordPlace } from "./phone-dock-store";

// The phone sends no mic level, so the wave holds a steady middle height.
const STEADY_LEVEL = 0.45;
const NEARLY_FULL =
  "This recording is almost as long as one file can hold. End it in the next few minutes and start another.";

/**
 * After Stop the phone keeps the take and uploads it in the background, so
 * the walk's Audio can't show it at once. The page looks for it on this
 * schedule (ms after Stop) until it lands, then hands it to the Audio list,
 * as the web recorder does with its own take. A reload of the route would
 * not do: the open walk keeps the data it opened with. A new Stop starts the
 * schedule again.
 */
export const KEPT_TAKE_REFRESH_MS = [1500, 4000, 8000, 15000, 30000, 60000] as const;

const KEPT_TAKE_COLUMNS = "id,duration_ms,storage_path,started_at,ended_at,paused_at,paused_duration_ms";

/** The walk's uploaded takes that started at or after `sinceMs`, with a minute's slack for the phone's clock. */
export async function findKeptTakes(walkthroughId: string, sinceMs: number): Promise<AudioRecordingRecord[]> {
  try {
    const { data, error } = await createClient()
      .from("audio_recordings")
      .select(KEPT_TAKE_COLUMNS)
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .not("storage_path", "is", null)
      .gte("started_at", new Date(sinceMs - 60_000).toISOString())
      .order("started_at", { ascending: false })
      .limit(5);
    if (error || !data) return [];
    return data as AudioRecordingRecord[];
  } catch {
    return [];
  }
}

export function NativeShellRecordingToggle({
  walkthroughId,
  onRecordingCompleted,
  findTakes = findKeptTakes,
}: {
  walkthroughId: string;
  onRecordingCompleted?: (recording: AudioRecordingRecord) => void;
  findTakes?: typeof findKeptTakes;
}) {
  const dockPlace = usePhoneDockRecordPlace(walkthroughId);
  const refreshTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const takeStartedAt = useRef<number | null>(null);
  const handedOver = useRef(new Set<string>());
  const completedRef = useRef(onRecordingCompleted);
  completedRef.current = onRecordingCompleted;
  const clearRefreshes = useCallback(() => {
    for (const t of refreshTimers.current) clearTimeout(t);
    refreshTimers.current = [];
  }, []);
  useEffect(() => clearRefreshes, [clearRefreshes]);
  const onStopKept = useCallback(() => {
    clearRefreshes();
    const since = takeStartedAt.current ?? Date.now() - 3 * 60 * 60 * 1000;
    let found = false;
    refreshTimers.current = KEPT_TAKE_REFRESH_MS.map((ms) =>
      setTimeout(() => {
        if (found) return;
        void findTakes(walkthroughId, since).then((takes) => {
          for (const take of takes) {
            if (handedOver.current.has(take.id)) continue;
            handedOver.current.add(take.id);
            found = true;
            completedRef.current?.(take);
          }
          if (found) clearRefreshes();
        });
      }, ms),
    );
  }, [clearRefreshes, findTakes, walkthroughId]);
  const rec = useNativeShellRecording(walkthroughId, window, onStopKept);
  const busy = rec.phase === "starting" || rec.phase === "stopping";
  const live = rec.phase === "recording" || rec.phase === "stopping";
  const thisWalk = rec.recordingWalkthroughId === walkthroughId;
  const isRecording = live && thisWalk;
  const elsewhere = live && !thisWalk && rec.recordingWalkthroughId !== null;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isRecording]);
  useEffect(() => {
    if (isRecording && rec.startedAtMs !== null) takeStartedAt.current = rec.startedAtMs;
  }, [isRecording, rec.startedAtMs]);
  const isPaused = isRecording && rec.pausedAtMs !== null;
  const elapsedMs =
    isRecording && rec.startedAtMs !== null
      ? Math.max(0, (rec.pausedAtMs ?? now) - rec.startedAtMs - rec.pausedMs)
      : 0;

  // The phone records at the Standard rate; one file holds this much (KAL-980).
  const nearlyFull =
    isRecording &&
    recordingRoom((elapsedMs / 8000) * RECORDING_BITS_PER_SECOND.std, RECORDING_BITS_PER_SECOND.std) !== "ok";
  const [fullNoteClosed, setFullNoteClosed] = useState(false);
  useEffect(() => {
    if (!nearlyFull) setFullNoteClosed(false);
  }, [nearlyFull]);
  const note =
    rec.message ?? (nearlyFull && !fullNoteClosed ? { text: NEARLY_FULL, tone: "info" as const } : null);
  const dismissNote = () => {
    if (rec.message) rec.dismissMessage();
    else setFullNoteClosed(true);
  };

  const shared = {
    isRecording,
    recordingElsewhere: elsewhere,
    onEndElsewhere: rec.stopAny,
    isPaused,
    displayedLevel: isRecording ? STEADY_LEVEL : 0,
    elapsedMs,
    isPending: busy,
    isUploading: rec.phase === "stopping" && thisWalk,
    // A PDF opened with no account has nowhere to keep a recording.
    onStart: () => (isDeviceWalkthrough(walkthroughId) ? askForAccount("recording") : rec.start()),
    onPause: rec.canPause ? rec.pause : undefined,
    onResume: rec.canPause ? rec.resume : undefined,
    onStop: rec.stop,
  };

  if (dockPlace) {
    return (
      <>
        {createPortal(<RecordingDockControl {...shared} />, dockPlace)}
        <RecordingNote
          error={note?.text ?? null}
          errorTone={note?.tone ?? "danger"}
          onDismissError={dismissNote}
        />
      </>
    );
  }
  return (
    <RecordingToggleView
      {...shared}
      error={note?.text ?? null}
      errorTone={note?.tone ?? "danger"}
      onDismissError={dismissNote}
    />
  );
}
