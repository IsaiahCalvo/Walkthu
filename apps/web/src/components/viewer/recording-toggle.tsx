"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  endWalkthroughRecordingAction,
  pauseWalkthroughRecordingAction,
  resumeWalkthroughRecordingAction,
  startWalkthroughRecordingAction,
} from "@/app/actions";

type Props = {
  walkthroughId: string;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
};

export function RecordingToggle({
  walkthroughId,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [micReady, setMicReady] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const isRecording = activeRecordingId !== null;
  const isPaused = isRecording && activeRecordingPausedAt !== null;
  const shouldMonitorMic = isRecording && !isPaused;

  useEffect(() => {
    let cancelled = false;

    function stopMonitor() {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      void audioContextRef.current?.close().catch(() => {});
      audioContextRef.current = null;
      setMicLevel(0);
      setMicReady(false);
    }

    if (!shouldMonitorMic) {
      stopMonitor();
      return stopMonitor;
    }

    async function startMonitor() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const context = new AudioContext();
        audioContextRef.current = context;
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.82;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        setMicReady(true);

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
      } catch {
        setMicReady(false);
        setMicLevel(0);
      }
    }

    void startMonitor();
    return () => {
      cancelled = true;
      stopMonitor();
    };
  }, [shouldMonitorMic]);

  function refreshAfterMutation() {
    router.refresh();
  }

  function handleStart() {
    setError(null);
    startTransition(async () => {
      const result = await startWalkthroughRecordingAction({ walkthroughId });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      onActiveRecordingChange(result.recordingId);
      onActiveRecordingPausedChange(false);
      refreshAfterMutation();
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
      onActiveRecordingPausedChange(true);
      refreshAfterMutation();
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
      onActiveRecordingPausedChange(false);
      refreshAfterMutation();
    });
  }

  function handleStop() {
    if (!activeRecordingId) return;
    setError(null);
    startTransition(async () => {
      const result = await endWalkthroughRecordingAction({
        recordingId: activeRecordingId,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      onActiveRecordingChange(null);
      onActiveRecordingPausedChange(false);
      refreshAfterMutation();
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
          aria-label={micReady ? "Microphone level" : "Microphone waiting"}
          title={isPaused ? "Paused" : micReady ? "Microphone active" : "Allow microphone access"}
          className={`flex h-8 w-[92px] items-center justify-center gap-[3px] rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 transition-opacity ${
            isPaused ? "opacity-45" : "opacity-100"
          }`}
        >
          {Array.from({ length: 9 }, (_, index) => {
            const centerWeight = 1 - Math.abs(index - 4) / 5;
            const animatedLevel = isPaused ? 0.08 : Math.max(0.08, micLevel * (0.45 + centerWeight));
            return (
              <span
                key={index}
                aria-hidden="true"
                className="w-[3px] rounded-full bg-[var(--accent)] transition-[height,opacity] duration-100 ease-out"
                style={{
                  height: `${6 + animatedLevel * 20}px`,
                  opacity: micReady ? 0.45 + animatedLevel * 0.55 : 0.22,
                }}
              />
            );
          })}
        </div>
      ) : null}

      {!isRecording ? (
        <button
          type="button"
          onClick={handleStart}
          disabled={isPending}
          className="rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:opacity-90 disabled:opacity-60"
        >
          Start Walkthrough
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
