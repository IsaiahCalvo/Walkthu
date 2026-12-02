"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDuration } from "./pin-layer/audio-recorder";

// Visual parity with the per-pin <AudioPlayer> in audio-carousel.tsx — same
// chunky-bar scrubber, play/pause glyph, rate selector, and elapsed/total
// labels — adapted to take a plain signed URL + a seed for the deterministic
// bar envelope. Used by the global Audio panel so the walkthrough-wide
// recording playback matches the per-pin look.

const WAVE_BARS = 44;
// Arrow keys on the waveform move this far; Page Up/Down move a tenth.
const KEY_STEP_MS = 5_000;
const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

function deterministicEnvelope(seed: string, n: number): number[] {
  let s = 0;
  for (let i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const r = (s & 0xffff) / 0xffff;
    const env = 0.4 + 0.6 * Math.abs(Math.sin((i / n) * Math.PI * 2.5));
    out.push(Math.max(0.15, env * (0.4 + r * 0.6)));
  }
  return out;
}

export type WalkthroughAudioPlayerProps = {
  src: string;
  // Stable id used to seed the bar envelope so the same recording always
  // renders with the same waveform shape across re-mounts. Recording id is a
  // good fit (one envelope per recording).
  seedKey: string;
  onTimeUpdateMs?: (currentMs: number) => void;
  // A request from outside (a transcript line) to move playback. A new object
  // each time, so the same line clicked twice still seeks.
  seekRequest?: { ms: number } | null;
};

export function WalkthroughAudioPlayer({
  src,
  seedKey,
  onTimeUpdateMs,
  seekRequest,
}: WalkthroughAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);
  const [rateOpen, setRateOpen] = useState(false);

  const barAmps = useMemo(() => deterministicEnvelope(seedKey, WAVE_BARS), [seedKey]);

  // WebM blobs from MediaRecorder report Infinity for `duration` until the
  // user seeks past the end (browser bug — the cues at the end of the file
  // never get parsed otherwise). Trick: seek to a huge time, listen for
  // durationchange, then snap back to 0.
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
  }, [src]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, src]);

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
      onTimeUpdateMs?.(Math.floor(cur * 1000));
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

  function seekToMs(ms: number) {
    const audio = audioRef.current;
    if (!audio) return;
    const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    const seconds = Math.max(0, dur > 0 ? Math.min(dur, ms / 1000) : ms / 1000);
    audio.currentTime = seconds;
    const nowMs = Math.floor(seconds * 1000);
    setProgress(dur > 0 ? seconds / dur : 0);
    setCurrentMs(nowMs);
    onTimeUpdateMs?.(nowMs);
  }

  const seekRef = useRef(seekToMs);
  useEffect(() => {
    seekRef.current = seekToMs;
  });
  useEffect(() => {
    if (seekRequest) seekRef.current(seekRequest.ms);
  }, [seekRequest]);

  function handleScrubClick(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekToMs(ratio * audio.duration * 1000);
  }

  function handleScrubKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    const durMs = audio.duration * 1000;
    const nowMs = audio.currentTime * 1000;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? nowMs + KEY_STEP_MS
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? nowMs - KEY_STEP_MS
          : e.key === "PageUp"
            ? nowMs + durMs / 10
            : e.key === "PageDown"
              ? nowMs - durMs / 10
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? durMs
                  : null;
    if (next === null) return;
    e.preventDefault();
    seekToMs(next);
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
        src={src}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />

      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          {elapsedLabel}
        </span>
        <div
          onClick={handleScrubClick}
          onKeyDown={handleScrubKey}
          role="slider"
          aria-label="Audio scrubber"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={`${elapsedLabel} of ${totalLabel}`}
          tabIndex={0}
          className="flex h-7 flex-1 cursor-pointer items-center gap-[2px]"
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
                      ? "var(--border-2)"
                      : fillPct >= 100
                        ? "var(--accent)"
                        : `linear-gradient(to right, var(--accent) ${fillPct}%, var(--border-2) ${fillPct}%)`,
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
          {rateOpen ? (
            <div className="flex items-center gap-1 rounded-full bg-[var(--bg-elev-2)] p-0.5 shadow-[0_6px_16px_rgba(0,0,0,0.25)]">
              {PLAYBACK_RATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={`Set playback speed ${option}x`}
                  onClick={() => chooseRate(option)}
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    option === rate
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {option}&times;
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            aria-label={`Playback speed ${rate}x`}
            aria-expanded={rateOpen}
            onClick={() => setRateOpen((open) => !open)}
            className="rounded-full bg-[var(--bg-elev-2)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
          >
            {rate}&times;
          </button>
        </div>
      </div>
    </div>
  );
}
