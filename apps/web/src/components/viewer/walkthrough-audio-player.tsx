"use client";

import { fetchFile } from "@/lib/fetch-file";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatDuration } from "./pin-layer/audio-recorder";

import { deterministicEnvelope, PLAYBACK_RATES, type PlaybackRate } from "./pin-layer/audio-carousel-model";

import { useAudioScrubber } from "./use-audio-scrubber";
import { seekableSound } from "@/vendor/survey-viewer/src/utils/seekableSound.js";

export type WalkthroughAudioPlayerProps = {
  src: string;
  barCount?: number;
  header?: React.ReactNode;
  onSourceUnavailable?: () => void;
  // Stable id used to seed the bar envelope so the same recording always
  // renders with the same waveform shape across re-mounts. Recording id is a
  // good fit (one envelope per recording).
  seedKey: string;
  onTimeUpdateMs?: (currentMs: number) => void;
  // A request from outside (a transcript line) to move playback. A new object
  // each time, so the same line clicked twice still seeks.
  seekRequest?: { ms: number } | null;
  // A request from outside (a Node's "Dropped at") to play from here. It may
  // come before the file has loaded; onPlayFromStarted says it was used.
  // With untilMs (a marked range) it stops there.
  playFrom?: { ms: number; untilMs?: number } | null;
  onPlayFromStarted?: () => void;
};

// A sound recorded in Firefox before KAL-1048 can't be moved about in. This
// gives an address for the same sound put right, or null when nothing was wrong.
async function mendedAddress(src: string): Promise<string | null> {
  try {
    const answer = await fetchFile(src);
    if (!answer.ok) return null;
    const sound = new Blob([await answer.arrayBuffer()], { type: "audio/webm" });
    const mended = await seekableSound(sound);
    return mended === sound ? null : URL.createObjectURL(mended);
  } catch {
    return null;
  }
}

// Seconds. Asking for it makes a browser find a recording's real length.
const PAST_ANY_END = 1e9;

// The default rate too: a sound that loads again after a failure goes back
// to it, and the button would still show the chosen speed.
function setSpeed(audio: HTMLAudioElement, rate: PlaybackRate) {
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
}

export function WalkthroughAudioPlayer({
  src,
  barCount = 44,
  header,
  onSourceUnavailable,
  seedKey,
  onTimeUpdateMs,
  seekRequest,
  playFrom,
  onPlayFromStarted,
}: WalkthroughAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const rateRef = useRef<HTMLDivElement>(null);
  const attempt = useRef(0);
  // `still` only moves to the spot, for a sound that stood paused there.
  const waiting = useRef<{ ms: number; untilMs?: number; still?: boolean } | null>(null);
  const left = useRef<{ seedKey: string; ms: number; playing: boolean } | null>(null);
  // Where a marked range ends. Moving through the sound by hand, or playing
  // on once it has stopped, leaves the range.
  const stopAtMs = useRef<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [mended, setMended] = useState<{ src: string; url: string } | null>(null);
  const mending = useRef<string | null>(null);
  const address = mended?.src === src ? mended.url : src;
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);
  const [rateOpen, setRateOpen] = useState(false);

  const barAmps = useMemo(() => deterministicEnvelope(seedKey, barCount), [seedKey, barCount]);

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
      playWaiting();
    };
    audio.addEventListener("durationchange", onSeek);
    audio.currentTime = PAST_ANY_END;
    // Firefox won't even start to look in one of its own older recordings.
    if (audio.seeking === false) void mend();
  }

  // Plays the same sound from a copy put right, from the same spot. False when
  // the file had nothing to put right.
  async function mend() {
    if (mending.current === src) return false;
    mending.current = src;
    const url = await mendedAddress(src);
    if (!url) return false;
    if (mending.current !== src) {
      URL.revokeObjectURL(url);
      return true;
    }
    const audio = audioRef.current;
    if (audio && !audio.paused && !audio.error) waiting.current ??= { ms: audio.currentTime * 1000 };
    setMended({ src, url });
    return true;
  }

  useEffect(() => () => {
    if (mended) URL.revokeObjectURL(mended.url);
  }, [mended]);

  // Read as the old player goes, before the browser stops it.
  useLayoutEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    return () => {
      const at = audio.currentTime;
      left.current = { seedKey, ms: at < PAST_ANY_END ? at * 1000 : 0, playing: !audio.paused };
    };
  }, [src, seedKey]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    attempt.current++;
    setFailed(false);
    audio.pause();
    audio.currentTime = 0;
    setPlaying(false);
    setRateOpen(false);
    // A new link to the same recording goes on where the old one was. The Audio
    // panel asks for one each time it opens, and the sound it had started from
    // a Node's spot went back to 0:00 and stopped.
    const from = left.current;
    left.current = null;
    if (from?.seedKey === seedKey) {
      if (!waiting.current && (from.ms > 0 || from.playing)) {
        waiting.current = { ms: from.ms, untilMs: stopAtMs.current ?? undefined, still: !from.playing };
      }
      return;
    }
    stopAtMs.current = null;
    setProgress(0);
    setCurrentMs(0);
    setDurationMs(0);
  }, [src, seedKey]);

  useEffect(() => {
    if (audioRef.current) setSpeed(audioRef.current, rate);
  }, [rate, src]);

  // The speed choices close like any menu: a press elsewhere, or Escape.
  useEffect(() => {
    if (!rateOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rateRef.current?.contains(event.target as Node)) setRateOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setRateOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [rateOpen]);

  useEffect(() => {
    return () => {
      mending.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Also run on timeupdate: a tab behind draws no frames but plays on.
  function stopAtRangeEnd() {
    const audio = audioRef.current;
    const end = stopAtMs.current;
    if (!audio || audio.paused || end === null || audio.currentTime * 1000 < end) return;
    stopAtMs.current = null;
    audio.pause();
  }

  function startProgressLoop() {
    function tick() {
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      const dur = isFinite(audio.duration) ? audio.duration : 0;
      const cur = audio.currentTime;
      onTimeUpdateMs?.(Math.floor(cur * 1000));
      // In the steps the bars and the clock show: a new value on every frame
      // drew the panel 60 times a second and held up everything else.
      const steps = barCount * 100;
      setProgress(dur > 0 ? Math.floor((cur / dur) * steps) / steps : 0);
      setCurrentMs(Math.floor(cur) * 1000);
      stopAtRangeEnd();
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  function stopPlaying() {
    attempt.current++;
    setPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  async function handlePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      stopPlaying();
      return;
    }
    const request = ++attempt.current;
    setFailed(false);
    try {
      if (audio.error) audio.load();
      await audio.play();
    } catch {
      // An intervening pause or a clip change also rejects play().
      if (audio !== audioRef.current || request !== attempt.current) return;
      stopPlaying();
      setFailed(true);
    }
  }

  function handlePlaying() {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    setPlaying(true);
    setFailed(false);
    startProgressLoop();
  }

  function handleEnded() {
    stopPlaying();
    setProgress(1);
    const duration = audioRef.current?.duration;
    if (duration && Number.isFinite(duration)) {
      const end = Math.floor(duration * 1000);
      setCurrentMs(end);
      onTimeUpdateMs?.(end);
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
    playWaiting();
  }

  function playWaiting() {
    const audio = audioRef.current;
    const from = waiting.current;
    if (!audio || from === null || !isFinite(audio.duration)) return;
    waiting.current = null;
    seekToMs(from.ms);
    stopAtMs.current = from.untilMs ?? null;
    if (from.still) return;
    const request = ++attempt.current;
    // A browser may refuse to start sound this long after the press. The
    // player then waits at the right spot for Play.
    void audio.play().catch(() => {
      if (audio === audioRef.current && request === attempt.current) stopPlaying();
    });
    onPlayFromStarted?.();
  }

  function seekToMs(ms: number) {
    const audio = audioRef.current;
    if (!audio) return;
    stopAtMs.current = null;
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

  const playWaitingRef = useRef(playWaiting);
  useEffect(() => {
    playWaitingRef.current = playWaiting;
  });
  useEffect(() => {
    if (!playFrom) return;
    waiting.current = playFrom;
    playWaitingRef.current();
  }, [playFrom]);

  const scrubber = useAudioScrubber(audioRef, seekToMs);

  function chooseRate(next: PlaybackRate) {
    setRate(next);
    setRateOpen(false);
  }

  const totalLabel = durationMs > 0 ? formatDuration(durationMs) : "--:--";
  const elapsedLabel = formatDuration(currentMs);
  const playedThreshold = progress * barCount;

  return (
    <div className="relative -my-1 flex flex-col gap-1 px-1 py-0">
      <audio
        ref={audioRef}
        key={src}
        src={address || undefined}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onPlaying={handlePlaying}
        onPause={stopPlaying}
        onTimeUpdate={stopAtRangeEnd}
        onError={async (event) => {
          const audio = event.currentTarget;
          stopPlaying();
          // Only the jump that finds the length: a link that died while the
          // sound played needs its new link at once, not another look.
          if (audio.currentTime >= PAST_ANY_END && (await mend())) return;
          // Another sound was picked while this one was looked at.
          if (audio !== audioRef.current) return;
          setFailed(true);
          onSourceUnavailable?.();
        }}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />

      {header}
      {failed || !src ? (
        <p role="alert" className="text-xs text-[var(--danger-text)]">
          {src ? "Couldn’t play this audio. Press Play to retry." : "Audio unavailable."}
        </p>
      ) : null}
      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          {elapsedLabel}
        </span>
        <div
          {...scrubber}
          role="slider"
          data-testid="audio-waveform"
          aria-label="Audio scrubber"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={`${elapsedLabel} of ${totalLabel}`}
          tabIndex={durationMs > 0 ? 0 : -1}
          aria-disabled={!(durationMs > 0)}
          className="flex h-11 min-w-0 flex-1 touch-none cursor-pointer select-none items-center gap-[2px] rounded-sm focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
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

      <div className="relative flex h-7 items-center justify-center phone:h-11 pointer-coarse:h-11">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          onClick={handlePlayPause}
          data-testid="audio-play"
          disabled={!src}
          className="inline-flex h-5 w-5 items-center justify-center text-[var(--text-primary)] rounded-full hover:text-[var(--accent)] focus-visible:outline-2 phone:size-11 pointer-coarse:size-11"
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

        <div ref={rateRef} className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {rateOpen ? (
            <div data-testid="audio-rate-options" data-menu-motion="up" className="absolute bottom-full right-0 z-10 flex items-center gap-1 rounded-full bg-[var(--bg-elev-2)] p-0.5 shadow-[0_6px_16px_rgba(0,0,0,0.25)]">
              {PLAYBACK_RATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={`Set playback speed ${option}x`}
                  onClick={() => chooseRate(option)}
                  aria-pressed={option === rate}
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums phone:size-11 pointer-coarse:size-11 ${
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
            data-testid="audio-rate"
            aria-expanded={rateOpen}
            onClick={() => setRateOpen((open) => !open)}
            className="rounded-full bg-[var(--bg-elev-2)] px-2 py-0.5 phone:min-h-11 phone:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-[11px] tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
          >
            {rate}&times;
          </button>
        </div>
      </div>
    </div>
  );
}
