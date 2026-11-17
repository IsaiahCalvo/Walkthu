"use client";

import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  endWalkthroughRecordingAction,
  pauseWalkthroughRecordingAction,
  resumeWalkthroughRecordingAction,
  startWalkthroughRecordingAction,
} from "@/app/actions/audio-actions";
import {
  startWalkthroughRecorder,
  type WalkthroughRecorderHandle,
} from "@/lib/walkthrough-audio";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import {
  displayedRecordingLevel,
  elapsedRecordingMs,
  optimisticCompletedRecording,
} from "./recording-toggle-model";
import { RecordingToggleView } from "./recording-toggle-view";

type Props = {
  walkthroughId: string;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
};

export function RecordingToggle({
  walkthroughId,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
  onRecordingCompleted,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Live elapsed-time display ("MM:SS" / "H:MM:SS" for >=1h). Computed on a
  // 250ms tick from absolute timestamps so it stays accurate across pauses
  // even if the tab loses focus (setInterval throttling) or the tick is
  // briefly delayed.
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtMsRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef(0);
  const pauseStartedAtMsRef = useRef<number | null>(null);

  // Mic stream + analyzer + recorder are all kept alive for the duration of
  // a recording (start through stop). Pause does NOT close the stream — the
  // MediaRecorder pause/resume preserves the chunk timeline, and reopening
  // getUserMedia would prompt the user again on some browsers.
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<WalkthroughRecorderHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  // Captured at handleStart so the optimistic AudioRecordingRecord we hand
  // back to the viewer on Stop has the right `started_at` without us having
  // to round-trip the server. The DB row was inserted at this same moment
  // server-side; small clock drift is acceptable for the panel's display.
  const startedAtRef = useRef<string | null>(null);

  const isRecording = activeRecordingId !== null;
  const isPaused = isRecording && activeRecordingPausedAt !== null;
  const displayedLevel = displayedRecordingLevel({ micLevel, isPaused });

  // Tick the elapsed-time display while recording. Updates 4×/second — fast
  // enough for an accurate `MM:SS` and easy on the React reconciler.
  useEffect(() => {
    if (!isRecording) return;

    let id = 0;
    function tick() {
      setElapsedMs(
        elapsedRecordingMs({
          startedAtMs: startedAtMsRef.current,
          pausedAccumMs: pausedAccumMsRef.current,
          pauseStartedAtMs: pauseStartedAtMsRef.current,
          nowMs: Date.now(),
        }),
      );
    }

    id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  function teardownMic() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    setMicLevel(0);
  }

  // Cleanup on unmount — if the user navigates away mid-recording the mic
  // and recorder must release, even though the DB row stays "active" until
  // a future Stop or expiry sweep.
  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.abort();
      } catch {
        // ignore
      }
      recorderRef.current = null;
      teardownMic();
    };
  }, []);

  // Open mic + start the analyzer rAF loop. Returns the live stream so the
  // caller can attach a MediaRecorder to it. Resolves null if permission
  // was denied or no audio device is available.
  async function openMicStream(): Promise<MediaStream | null> {
    if (streamRef.current) return streamRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const context = new AudioContext();
      audioContextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      function tick() {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const sample of data) {
          const centered = (sample - 128) / 128;
          sum += centered * centered;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicLevel(Math.min(1, rms * 5));
        rafRef.current = requestAnimationFrame(tick);
      }
      tick();
      return stream;
    } catch {
      return null;
    }
  }

  function handleStart() {
    // A PDF opened with no account has nowhere to keep a recording.
    if (isDeviceWalkthrough(walkthroughId)) {
      askForAccount("recording");
      return;
    }
    setError(null);
    startTransition(async () => {
      // Open the mic FIRST — if the user denies permission we don't want a
      // dangling DB row marked active with no audio source.
      const stream = await openMicStream();
      if (!stream) {
        setError(
          "Microphone access blocked. Allow it in your browser settings to record.",
        );
        return;
      }

      const result = await startWalkthroughRecordingAction({ walkthroughId });
      if (!result.ok) {
        setError(result.reason);
        teardownMic();
        return;
      }

      try {
        recorderRef.current = startWalkthroughRecorder({
          stream,
          recordingId: result.recordingId,
        });
      } catch (e) {
        // MediaRecorder unsupported (very old browser) — keep the lifecycle
        // working anyway so the user gets the visual indicator and
        // session-tracking. We just won't have audio bytes.
        console.warn("[recording-toggle] MediaRecorder unavailable", e);
      }

      const nowMs = Date.now();
      startedAtRef.current = new Date(nowMs).toISOString();
      startedAtMsRef.current = nowMs;
      pausedAccumMsRef.current = 0;
      pauseStartedAtMsRef.current = null;
      setElapsedMs(0);
      onActiveRecordingChange(result.recordingId);
      onActiveRecordingPausedChange(false);
    });
  }

  function handlePause() {
    if (!activeRecordingId) return;
    setError(null);
    startTransition(async () => {
      const result = await pauseWalkthroughRecordingAction({
        recordingId: activeRecordingId,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      try {
        recorderRef.current?.pause();
      } catch {
        // ignore — recorder may have raced into stop
      }
      pauseStartedAtMsRef.current = Date.now();
      onActiveRecordingPausedChange(true);
    });
  }

  function handleResume() {
    if (!activeRecordingId) return;
    setError(null);
    startTransition(async () => {
      const result = await resumeWalkthroughRecordingAction({
        recordingId: activeRecordingId,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      try {
        recorderRef.current?.resume();
      } catch {
        // ignore
      }
      if (pauseStartedAtMsRef.current !== null) {
        pausedAccumMsRef.current += Date.now() - pauseStartedAtMsRef.current;
        pauseStartedAtMsRef.current = null;
      }
      onActiveRecordingPausedChange(false);
    });
  }

  function handleStop() {
    if (!activeRecordingId) return;
    setError(null);
    const completedRecordingId = activeRecordingId;
    const startedAt = startedAtRef.current;
    startedAtRef.current = null;
    startTransition(async () => {
      const recHandle = recorderRef.current;
      recorderRef.current = null;

      // Stop the DB lifecycle first so the row is closed even if the upload
      // hangs; the user's UI snaps back to the Start state immediately and
      // the upload resolves in the background. If the upload fails we
      // surface a non-blocking warning.
      // A rejected action here would reach the viewer's error boundary, so a
      // failure to reach the server becomes a note like any other.
      const endResult = await endWalkthroughRecordingAction({
        recordingId: completedRecordingId,
      }).catch(() => ({
        ok: false as const,
        reason: "Couldn't reach the server.",
      }));
      onActiveRecordingChange(null);
      onActiveRecordingPausedChange(false);
      if (!endResult.ok) {
        setError(endResult.reason);
      }

      let storagePath: string | null = null;
      if (recHandle) {
        setIsUploading(true);
        const uploadResult = await recHandle.stopAndUpload();
        setIsUploading(false);
        if (uploadResult.ok) {
          storagePath = uploadResult.storagePath;
        } else {
          setError(
            (prev) =>
              prev ?? `The audio didn't upload. ${uploadResult.reason}`,
          );
        }
      }

      teardownMic();
      startedAtMsRef.current = null;
      pausedAccumMsRef.current = 0;
      pauseStartedAtMsRef.current = null;
      setElapsedMs(0);

      // Hand the freshly-completed recording up to the viewer so the global
      // Audio panel sees it without a route refresh. Only emit when both the
      // DB end succeeded AND the audio bytes landed (storage_path filled),
      // otherwise the panel would try to fetch a signed URL for a row that
      // has none and surface an error.
      if (
        endResult.ok &&
        storagePath &&
        startedAt &&
        onRecordingCompleted
      ) {
        onRecordingCompleted(
          optimisticCompletedRecording({
            id: completedRecordingId,
            storagePath,
            startedAt,
            endedAt: new Date().toISOString(),
            durationMs: endResult.durationMs,
          }),
        );
      }
    });
  }

  return (
    <RecordingToggleView
      isRecording={isRecording}
      isPaused={isPaused}
      displayedLevel={displayedLevel}
      elapsedMs={elapsedMs}
      isPending={isPending}
      isUploading={isUploading}
      error={error}
      onStart={handleStart}
      onPause={handlePause}
      onResume={handleResume}
      onStop={handleStop}
      onDismissError={() => setError(null)}
    />
  );
}
