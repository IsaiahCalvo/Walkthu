"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  endWalkthroughRecordingAction,
  pauseWalkthroughRecordingAction,
  resumeWalkthroughRecordingAction,
  startWalkthroughRecordingAction,
} from "@/app/actions";
import {
  startWalkthroughRecorder,
  type WalkthroughRecorderHandle,
} from "@/lib/walkthrough-audio";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { WalkthroughWave } from "./walkthrough-wave";

type Props = {
  walkthroughId: string;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
};

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = seconds.toString().padStart(2, "0");
  if (hours > 0) {
    const mm = minutes.toString().padStart(2, "0");
    return `${hours}:${mm}:${ss}`;
  }
  return `${minutes}:${ss}`;
}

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
  const displayedLevel = isPaused ? 0 : micLevel;

  // Tick the elapsed-time display while recording. Updates 4×/second — fast
  // enough for an accurate `MM:SS` and easy on the React reconciler.
  useEffect(() => {
    if (!isRecording) {
      setElapsedMs(0);
      return;
    }
    let id = 0;
    function tick() {
      const startedAtMs = startedAtMsRef.current;
      if (startedAtMs === null) return;
      const now = Date.now();
      const wallElapsed = now - startedAtMs;
      const pauseElapsed =
        pausedAccumMsRef.current +
        (pauseStartedAtMsRef.current !== null
          ? now - pauseStartedAtMsRef.current
          : 0);
      setElapsedMs(Math.max(0, wallElapsed - pauseElapsed));
    }
    tick();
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
      const endResult = await endWalkthroughRecordingAction({
        recordingId: completedRecordingId,
      });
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
              prev ?? `Audio saved locally but upload failed: ${uploadResult.reason}`,
          );
        }
      }

      teardownMic();
      startedAtMsRef.current = null;
      pausedAccumMsRef.current = 0;
      pauseStartedAtMsRef.current = null;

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
        onRecordingCompleted({
          id: completedRecordingId,
          storage_path: storagePath,
          started_at: startedAt,
          ended_at: new Date().toISOString(),
          duration_ms: endResult.durationMs,
          paused_at: null,
          // We don't track the per-segment paused total client-side — the DB
          // row has the authoritative value, but the panel doesn't display
          // it. Default 0 keeps the optimistic record well-typed.
          paused_duration_ms: 0,
        });
      }
    });
  }

  return (
    <div className="flex items-center gap-2" data-testid="recording-toggle">
      {isRecording ? (
        <span
          aria-label={isPaused ? "Walkthrough paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          data-testid="recording-indicator"
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            isPaused ? "bg-amber-400" : "animate-pulse bg-red-500"
          }`}
        />
      ) : null}

      {isRecording ? (
        <div
          aria-label={isPaused ? "Recording paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          className={`flex h-8 w-[92px] items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 transition-opacity ${
            isPaused ? "opacity-60" : "opacity-100"
          }`}
        >
          <WalkthroughWave level={displayedLevel} paused={isPaused} />
        </div>
      ) : null}

      {isRecording ? (
        <span
          aria-label="Elapsed recording time"
          className={`tabular-nums text-[13px] font-medium tracking-tight transition-colors ${
            isPaused ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
          }`}
        >
          {formatElapsed(elapsedMs)}
        </span>
      ) : null}

      {!isRecording ? (
        <button
          type="button"
          onClick={handleStart}
          disabled={isPending || isUploading}
          className="rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:opacity-90 disabled:opacity-60"
        >
          {isUploading ? "Saving…" : "Start Walkthrough"}
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={isPaused ? handleResume : handlePause}
            disabled={isPending}
            className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] disabled:opacity-60"
          >
            {isPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={handleStop}
            disabled={isPending}
            className="rounded-md border border-red-500 bg-red-500 px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-60"
          >
            Stop Walkthrough
          </button>
        </>
      )}

      {error ? (
        <span
          role="alert"
          className="text-[12px] text-[var(--destructive,#dc2626)]"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
