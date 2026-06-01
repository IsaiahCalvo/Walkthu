import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { MediaRecord } from "@/lib/walkthroughs";
import { WalkthroughWave } from "../walkthrough-wave";
import { formatDuration } from "./audio-recorder";
import {
  deterministicEnvelope,
  PLAYBACK_RATES,
  WAVE_BARS,
  type PlaybackRate,
} from "./audio-carousel-model";
import { WalkthroughSessionBadge } from "./walkthrough-session-badge";

export function UploadingPlayer() {
  const barAmps = useMemo(() => deterministicEnvelope("uploading-recording", WAVE_BARS), []);
  return (
    <div
      className="relative -my-1 flex flex-col gap-1 px-1 py-0"
      data-testid="audio-uploading-slide"
    >
      <div className="flex h-5 items-center justify-end">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent,#4d8dff)]" aria-hidden />
      </div>
      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          --:--
        </span>
        <div
          className="flex h-7 flex-1 items-center gap-[2px]"
          data-testid="audio-uploading-waveform"
        >
          {barAmps.map((amp, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="flex-1 animate-pulse rounded-sm bg-[var(--accent,#4d8dff)]"
              style={{
                height: `${Math.max(4, amp * 28)}px`,
                opacity: 0.22 + ((i % 5) / 10),
              }}
            />
          ))}
        </div>
        <span className="min-w-[31px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          --:--
        </span>
      </div>
      <div className="relative flex h-7 items-center justify-center text-[11px] text-[var(--text-secondary)]">
        Uploading recording
      </div>
    </div>
  );
}

export function RecordingPlayer({
  elapsedMs,
  level,
  paused,
  onPauseToggle,
}: {
  elapsedMs: number;
  level: number;
  paused: boolean;
  onPauseToggle?: () => void;
}) {
  return (
    <div
      className="relative -my-1 flex flex-col gap-1 px-1 py-0"
      data-testid="audio-recording-slide"
    >
      <div className="flex h-5 items-center justify-end">
        <span
          className={`h-2 w-2 rounded-full bg-red-500 ${paused ? "" : "animate-pulse"}`}
          aria-hidden
        />
      </div>
      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          {formatDuration(elapsedMs)}
        </span>
        <div
          role="meter"
          aria-label="Recording microphone level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level * 100)}
          className="flex h-7 min-w-0 flex-1 items-center"
          data-testid="audio-recording-waveform"
        >
          <WalkthroughWave level={paused ? 0 : level} paused={paused} width={160} height={24} />
        </div>
        <span className="min-w-[31px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          {paused ? "PAUSED" : "REC"}
        </span>
      </div>
      <div className="relative flex h-7 items-center justify-center">
        <button
          type="button"
          onClick={onPauseToggle}
          disabled={!onPauseToggle}
          aria-label={paused ? "Resume recording" : "Pause recording"}
          className="rounded px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-40"
          data-testid="audio-recording-pause-toggle"
        >
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
    </div>
  );
}

export function AudioPlayer({
  item,
  onDelete,
  onSourceUnavailable,
}: {
  item: MediaRecord;
  onDelete: () => void;
  onSourceUnavailable?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);
  const [rateOpen, setRateOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const barAmps = useMemo(() => deterministicEnvelope(item.id, WAVE_BARS), [item.id]);

  function fixInfinityDuration() {
    const audio = audioRef.current;
    if (!audio || isFinite(audio.duration)) return;
    const onSeek = () => {
      audio.removeEventListener("durationchange", onSeek);
      audio.currentTime = 0;
      setDurationMs(Math.floor((audio.duration || 0) * 1000));
    };
    audio.addEventListener("durationchange", onSeek);
    audio.currentTime = 1e9;
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setPlaying(false);
    setProgress(0);
    setCurrentMs(0);
    setDurationMs(0);
    setRateOpen(false);
    setConfirmDeleteOpen(false);
  }, [item.id]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, item.id]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  function startProgressLoop() {
    function tick() {
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      const dur = isFinite(audio.duration) ? audio.duration : 0;
      const cur = audio.currentTime;
      setProgress(dur > 0 ? cur / dur : 0);
      setCurrentMs(Math.floor(cur * 1000));
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  function handlePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
      setPlaying(true);
      startProgressLoop();
    } else {
      audio.pause();
      setPlaying(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    }
  }

  function handleEnded() {
    setPlaying(false);
    setProgress(1);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  function handleLoadedMetadata() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isFinite(audio.duration)) {
      fixInfinityDuration();
      return;
    }
    setDurationMs(Math.floor(audio.duration * 1000));
  }

  function handleScrubClick(e: MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
    setCurrentMs(Math.floor(audio.currentTime * 1000));
  }

  function chooseRate(next: PlaybackRate) {
    setRate(next);
    setRateOpen(false);
  }

  const totalLabel = durationMs > 0 ? formatDuration(durationMs) : "--:--";
  const elapsedLabel = formatDuration(currentMs);
  const playedThreshold = progress * WAVE_BARS;

  return (
    <div className="relative -my-1 flex flex-col gap-1 px-1 py-0">
      <audio
        ref={audioRef}
        src={item.signedUrl ?? ""}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onError={onSourceUnavailable}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />

      <div className="flex h-5 items-center justify-end">
        <WalkthroughSessionBadge
          startedAt={item.createdDuringRecordingStartedAt}
          className="mr-auto"
        />
        <button
          type="button"
          aria-label="Remove audio"
          title="Remove audio"
          onClick={() => setConfirmDeleteOpen(true)}
          className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
          data-testid="audio-delete"
        >
          &times;
        </button>
      </div>

      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          {elapsedLabel}
        </span>
        <div
          ref={waveRef}
          onClick={handleScrubClick}
          role="slider"
          aria-label="Audio scrubber"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={0}
          className="flex h-7 flex-1 cursor-pointer items-center gap-[2px]"
          data-testid="audio-waveform"
        >
          {barAmps.map((amp, i) => {
            const fill = Math.max(0, Math.min(1, playedThreshold - i));
            const fillPct = Math.round(fill * 100);
            return (
              <span
                key={i}
                aria-hidden="true"
                className="flex-1 rounded-sm"
                style={{
                  height: `${Math.max(4, amp * 28)}px`,
                  background:
                    fillPct <= 0
                      ? "rgba(255,255,255,0.18)"
                      : fillPct >= 100
                        ? "var(--accent, #4d8dff)"
                        : `linear-gradient(to right, var(--accent, #4d8dff) ${fillPct}%, rgba(255,255,255,0.18) ${fillPct}%)`,
                }}
              />
            );
          })}
        </div>
        <span className="min-w-[31px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          {totalLabel}
        </span>
      </div>

      <div className="relative flex h-7 items-center justify-center">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          onClick={handlePlayPause}
          className="inline-flex h-5 w-5 items-center justify-center text-[var(--text-primary)] outline-none hover:text-[var(--accent)] focus:outline-none focus-visible:outline-none"
          data-testid="audio-play"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <div className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {rateOpen && (
            <div
              className="flex items-center gap-1 rounded-full bg-[var(--bg-elev-2,rgba(255,255,255,0.06))] p-0.5 shadow-[0_6px_16px_rgba(0,0,0,0.25)]"
              data-testid="audio-rate-options"
            >
              {PLAYBACK_RATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={`Set playback speed ${option}x`}
                  onClick={() => chooseRate(option)}
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    option === rate
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {option}&times;
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            aria-label={`Playback speed ${rate}x`}
            aria-expanded={rateOpen}
            onClick={() => setRateOpen((open) => !open)}
            className="rounded-full bg-[var(--bg-elev-2,rgba(255,255,255,0.06))] px-2 py-0.5 text-[11px] tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elev-3,rgba(255,255,255,0.1))]"
            data-testid="audio-rate"
          >
            {rate}&times;
          </button>
        </div>
      </div>

      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete audio confirmation"
          className="absolute inset-0 z-10 flex flex-col justify-center gap-3 rounded-md bg-[var(--surface-card,#1f2430)] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
          data-testid="audio-delete-confirm"
        >
          <p className="m-0 text-center text-[13px] font-medium text-[var(--text-primary)]">
            Are you sure you want to delete this audio?
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="rounded px-3 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDelete();
              }}
              className="rounded bg-[var(--accent-danger,#dc2626)] px-3 py-1 text-[11px] font-medium text-white hover:brightness-110"
              data-testid="audio-delete-confirm-button"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
