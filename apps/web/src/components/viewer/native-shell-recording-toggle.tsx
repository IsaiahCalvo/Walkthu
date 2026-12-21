"use client";

// Start and Stop inside Walkthru's phone app (KAL-966 phase B): the same
// controls as RecordingToggle, but the phone records, so a take keeps going
// with the screen off. The phone keeps the take and uploads it; it shows in
// Audio once it lands. The phone's recorder has no pause, as before.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useNativeShellRecording } from "@/lib/native-shell-recording";
import { RecordingPhoneNote, RecordingToggleView } from "./recording-toggle-view";
import { RecordingDockControl } from "./recording-dock-control";
import { usePhoneDockStart } from "./phone-dock-store";

// The phone sends no mic level, so the wave holds a steady middle height.
const STEADY_LEVEL = 0.45;

/**
 * After Stop the phone keeps the take and uploads it in the background, so
 * the walk's Audio can't show it at once. The page reloads its data on this
 * schedule (ms after Stop) until the upload has had time to land; each
 * reload is cheap and a new Stop starts the schedule again.
 */
export const KEPT_TAKE_REFRESH_MS = [1500, 4000, 8000, 15000, 30000, 60000] as const;

export function NativeShellRecordingToggle({ walkthroughId }: { walkthroughId: string }) {
  const dockStart = usePhoneDockStart(walkthroughId);
  const router = useRouter();
  const refreshTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearRefreshes = useCallback(() => {
    for (const t of refreshTimers.current) clearTimeout(t);
    refreshTimers.current = [];
  }, []);
  useEffect(() => clearRefreshes, [clearRefreshes]);
  const onStopKept = useCallback(() => {
    clearRefreshes();
    refreshTimers.current = KEPT_TAKE_REFRESH_MS.map((ms) => setTimeout(() => router.refresh(), ms));
  }, [clearRefreshes, router]);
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
  const elapsedMs = isRecording && rec.startedAtMs !== null ? Math.max(0, now - rec.startedAtMs) : 0;

  const shared = {
    isRecording,
    recordingElsewhere: elsewhere,
    onEndElsewhere: rec.stopAny,
    isPaused: false,
    displayedLevel: isRecording ? STEADY_LEVEL : 0,
    elapsedMs,
    isPending: busy,
    isUploading: rec.phase === "stopping" && thisWalk,
    onStart: rec.start,
    onStop: rec.stop,
  };

  if (dockStart) {
    return (
      <>
        {createPortal(<RecordingDockControl {...shared} />, dockStart)}
        <RecordingPhoneNote
          error={rec.message?.text ?? null}
          errorTone={rec.message?.tone ?? "danger"}
          onDismissError={rec.dismissMessage}
        />
      </>
    );
  }
  return (
    <RecordingToggleView
      {...shared}
      error={rec.message?.text ?? null}
      errorTone={rec.message?.tone ?? "danger"}
      onDismissError={rec.dismissMessage}
    />
  );
}
