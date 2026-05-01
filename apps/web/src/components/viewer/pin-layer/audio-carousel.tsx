"use client";
import { useRef, useState, useEffect, useTransition, useMemo } from "react";
import { formatDuration } from "./audio-recorder";
import { deleteAudioAction } from "@/app/actions";
import type { MediaRecord } from "@/lib/walkthroughs";

export type AudioCarouselProps = {
  items: MediaRecord[];
  thumbSize?: "compact" | "full";
  uploading?: boolean;
  recording?: {
    elapsedMs: number;
    level: number;
    samples: Uint8Array;
  };
  onDeleted?: (id: string) => void;
};

const WAVE_BARS = 24;
const PLAYBACK_RATES = [1, 1.5, 2, 0.5] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

/**
 * Stable pseudo-random envelope keyed by audio id, used as the per-bar
 * amplitude when the real waveform isn't decoded yet (Phase 5 can swap in
 * `AudioContext.decodeAudioData` peak-detection without touching this UI).
 * Deterministic so the bars don't reshuffle across re-renders.
 */
function deterministicEnvelope(id: string, n: number): number[] {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const r = (seed & 0xffff) / 0xffff; // 0..1
    const env = 0.4 + 0.6 * Math.abs(Math.sin((i / n) * Math.PI * 2.5));
    out.push(Math.max(0.15, env * (0.4 + r * 0.6)));
  }
  return out;
}

/**
 * Slide-deck carousel for audio items attached to a pin.
 *
 * 03.5-09k UX (mockup AE/3): three stacked rows in a single tight column —
 *   Row 1: start-time · waveform (24 chunky bars, click-to-seek) · end-time
 *   Row 2: minimal play glyph · 1×/1.5×/2×/0.5× speed chip
 *   Row 3: ‹ prev · `i / N` counter · next ›
 * No big play-button circle, no hidden chrome — every control is one row deep.
 * D-29: returns null when items is empty.
 */
export function AudioCarousel({
  items,
  uploading = false,
  recording,
  onDeleted,
}: AudioCarouselProps) {
  const [index, setIndex] = useState(0);
  const [, startDelete] = useTransition();

  if (items.length === 0) {
    if (!uploading && !recording) return null;
    return (
      <div
        data-testid="audio-carousel"
        className="px-1 text-[11px] text-[var(--text-secondary)]"
      >
        {recording
          ? `Recording ${formatDuration(recording.elapsedMs)}`
          : "Uploading audio..."}
      </div>
    );
  }

  const safeIndex = Math.min(index, items.length - 1);
  const item = items[safeIndex];

  function handleDelete() {
    startDelete(async () => {
      const result = await deleteAudioAction({ audioId: item.id });
      if (result.ok) {
        onDeleted?.(item.id);
        if (safeIndex >= items.length - 1 && safeIndex > 0) {
          setIndex(safeIndex - 1);
        }
      }
    });
  }

  return (
    <div data-testid="audio-carousel" className="px-1">
      <AudioPlayer item={item} onDelete={handleDelete} />

      {/* Row 3 — prev | counter | next. Always rendered (even when items.length === 1
          counter still tells the user "1 / 1") so the layout doesn't shift between
          single-audio and multi-audio nodes. */}
      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous audio"
          disabled={safeIndex === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="inline-flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          ‹
        </button>
        <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
          {safeIndex + 1} / {items.length}
        </span>
        <button
          type="button"
          aria-label="Next audio"
          disabled={safeIndex === items.length - 1}
          onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
          className="inline-flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          ›
        </button>
      </div>
    </div>
  );
}

function AudioPlayer({ item, onDelete }: { item: MediaRecord; onDelete: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);

  const barAmps = useMemo(() => deterministicEnvelope(item.id, WAVE_BARS), [item.id]);

  // 03.5-09k: WebM blobs from MediaRecorder ship without a duration in their
  // metadata, so HTMLMediaElement.duration returns Infinity until you seek
  // past the end. The standard fix: jump to a huge currentTime, wait for the
  // browser to recompute duration, then seek back to 0. This is harmless for
  // mp3 / mp4 / wav (their duration is already finite) — the branch is taken
  // only when needed.
  function fixInfinityDuration() {
    const audio = audioRef.current;
    if (!audio || isFinite(audio.duration)) return;
    const onSeek = () => {
      audio.removeEventListener("durationchange", onSeek);
      audio.currentTime = 0;
      if (typeof window !== "undefined") {
        console.log("[audio:duration-fixed]", {
          id: item.id,
          duration: audio.duration,
        });
      }
      setDurationMs(Math.floor((audio.duration || 0) * 1000));
    };
    audio.addEventListener("durationchange", onSeek);
    audio.currentTime = 1e9;
  }

  // Stop playback when the item changes (carousel navigation).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setPlaying(false);
    setProgress(0);
    setCurrentMs(0);
    setDurationMs(0);
  }, [item.id]);

  // Apply playback rate when it changes.
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, item.id]);

  // Cancel any pending rAF on unmount.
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
      if (typeof window !== "undefined") {
        console.log("[audio:play]", {
          id: item.id,
          rate,
          duration: audio.duration,
        });
      }
    } else {
      audio.pause();
      setPlaying(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (typeof window !== "undefined") {
        console.log("[audio:pause]", { id: item.id, currentMs });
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
      if (typeof window !== "undefined") {
        console.log("[audio:duration-infinite]", { id: item.id });
      }
      fixInfinityDuration();
      return;
    }
    setDurationMs(Math.floor(audio.duration * 1000));
  }

  // Click-to-scrub on the waveform: convert clientX → ratio of waveform width
  // → audio.currentTime. Works for both the bars and any space between them.
  function handleScrubClick(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
    setCurrentMs(Math.floor(audio.currentTime * 1000));
    if (typeof window !== "undefined") {
      console.log("[audio:scrub]", { id: item.id, ratio: Number(ratio.toFixed(3)) });
    }
  }

  function cycleRate() {
    setRate((prev) => {
      const i = PLAYBACK_RATES.indexOf(prev);
      const next = PLAYBACK_RATES[(i + 1) % PLAYBACK_RATES.length];
      if (typeof window !== "undefined") {
        console.log("[audio:rate]", { id: item.id, from: prev, to: next });
      }
      return next;
    });
  }

  // Format `MM:SS` — the elapsed time gets the remaining-seconds-rounded-down
  // treatment (so the counter doesn't tick past the displayed total).
  const totalLabel = durationMs > 0 ? formatDuration(durationMs) : "—:—";
  const elapsedLabel = formatDuration(currentMs);

  // Played-bar count — bars whose left edge is within the played fraction.
  const playedThreshold = progress * WAVE_BARS;

  return (
    <div className="group flex flex-col gap-2 px-1 py-1">
      <audio
        ref={audioRef}
        src={item.signedUrl ?? ""}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />

      {/* Row 1 — start time | chunky waveform | end time */}
      <div className="flex items-center gap-2">
        <span className="min-w-[34px] text-[11px] tabular-nums text-[var(--text-secondary)]">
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
          className="flex flex-1 items-center gap-[3px] h-7 cursor-pointer"
          data-testid="audio-waveform"
        >
          {barAmps.map((amp, i) => {
            const lit = i < playedThreshold;
            return (
              <span
                key={i}
                aria-hidden="true"
                className="flex-1 rounded-sm transition-colors duration-75"
                style={{
                  height: `${Math.max(4, amp * 28)}px`,
                  background: lit
                    ? "var(--accent, #4d8dff)"
                    : "rgba(255,255,255,0.18)",
                }}
              />
            );
          })}
        </div>
        <span className="min-w-[34px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          {totalLabel}
        </span>
      </div>

      {/* Row 2 — minimal play glyph + speed chip + hover delete (right-aligned) */}
      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          onClick={handlePlayPause}
          className="inline-flex h-5 w-5 items-center justify-center text-[var(--text-primary)] hover:text-[var(--accent)]"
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
        <button
          type="button"
          aria-label={`Playback speed ${rate}x`}
          onClick={cycleRate}
          className="rounded-full bg-[var(--bg-elev-2,rgba(255,255,255,0.06))] px-2 py-0.5 text-[11px] tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elev-3,rgba(255,255,255,0.1))]"
          data-testid="audio-rate"
        >
          {rate}×
        </button>
        <button
          type="button"
          aria-label="Remove audio"
          title="Remove"
          onClick={onDelete}
          className="ml-auto inline-flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100"
          data-testid="audio-delete"
        >
          ×
        </button>
      </div>
    </div>
  );
}
