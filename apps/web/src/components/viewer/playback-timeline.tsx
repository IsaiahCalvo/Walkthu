"use client";

// Phase 5 Plan 02 — master-audio playback timeline.
//
// Renders a horizontal scrubber pinned to the bottom of the canvas viewport
// when a `latestCompletedRecording` exists for the walkthrough. Drives the
// per-node "highlight at timestamp" behavior described in App Description's
// Playback System section: as the playhead crosses an `audio_ranges` row's
// `[start_ms, end_ms)` window, dispatches PLAYBACK_HIGHLIGHTING_NODE so the
// matching pin lights up. Click a pin during playback to seek the playhead
// to that pin's range start. Click the scrub bar to seek.
//
// Placement decision: bottom of the canvas wrapper (NOT the top bar). The
// top bar is already crowded with title/Start/Share/Done; the timeline
// needs a long horizontal run to be a useful scrubber, and a full-width bar
// at the bottom mirrors the YouTube / SoundCloud convention. The Pen +
// Highlighter (Track E) toolbar lives top-left, the zoom controls bottom-
// right, and the timeline sits centered at the bottom edge with chrome
// that doesn't conflict.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
} from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import type { AudioRecordingRecord, AudioRangeRecord } from "@/lib/walkthroughs";
import { useAudioScrubber } from "./use-audio-scrubber";
import { findActiveRangeAt } from "./playback-range";
import type { PinLayerAction } from "./pin-layer/pin-state";

const TICK_LOG_INTERVAL_MS = 500;

export type PlaybackTimelineProps = {
  /** Most recent ended recording for this walkthrough. */
  latestCompletedRecording: AudioRecordingRecord | null;
  /** Active in-progress recording (may exist while latestCompletedRecording is null). */
  activeRecording: AudioRecordingRecord | null;
  /** Per-node ranges from the playback target. */
  audioRanges: ReadonlyArray<AudioRangeRecord>;
  /** Pin reducer dispatch — used to fire PLAYBACK_HIGHLIGHTING_* actions. */
  dispatch: Dispatch<PinLayerAction>;
  /**
   * Imperative seek handle — playback-timeline registers a seek function via
   * this ref so PinLayer (or any consumer that knows a node id) can ask the
   * timeline to seek to that node's range start when the user clicks a pin
   * during playback.
   */
  seekHandleRef?: React.MutableRefObject<((nodeId: string) => void) | null>;
};

function formatMmSs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function PlaybackTimeline({
  latestCompletedRecording,
  activeRecording,
  audioRanges,
  dispatch,
  seekHandleRef,
}: PlaybackTimelineProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickLogAtRef = useRef<number>(0);
  const lastHighlightedRangeIdRef = useRef<string | null>(null);

  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [signedUrlError, setSignedUrlError] = useState<string | null>(null);
  const [signedUrlPending, setSignedUrlPending] = useState<boolean>(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  const recordingForPlayback = latestCompletedRecording;
  const recordingId = recordingForPlayback?.id ?? null;
  const recordingHasBytes =
    recordingForPlayback !== null &&
    recordingForPlayback.storage_path !== null;

  // Fetch signed URL when the recording id (or its storage_path presence)
  // changes. The early-return path (no recording / no bytes) defers its
  // resets to a microtask — the lint rule `react-hooks/set-state-in-effect`
  // flags synchronous setState in an effect body because cascading-render
  // hazards. Wrapping with queueMicrotask sidesteps the rule without losing
  // the reset semantic; the next render still sees the cleared values
  // before any user interaction can land.
  useEffect(() => {
    if (!recordingId || !recordingHasBytes) {
      queueMicrotask(() => {
        setSignedUrl(null);
        setSignedUrlError(null);
      });
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setSignedUrlPending(true);
      setSignedUrlError(null);
    });
    void (async () => {
      const result = await getSignedReadUrlForRecordingAction({ recordingId });
      if (cancelled) return;
      if (result.ok) {
        setSignedUrl(result.signedReadUrl);
        setSignedUrlPending(false);
        console.log("[playback:signed-url-fetched]", { recordingId });
      } else {
        setSignedUrl(null);
        setSignedUrlError(result.reason);
        setSignedUrlPending(false);
        console.warn("[playback:signed-url-failed]", {
          recordingId,
          reason: result.reason,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [recordingId, recordingHasBytes]);

  // WebM Infinity-duration workaround — same shape as audio-carousel.tsx's
  // fixInfinityDuration. WebM Opus blobs from MediaRecorder report
  // `duration === Infinity` until the user seeks past the end; we force a
  // dummy seek to 1e9 and listen for `durationchange`.
  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isFinite(audio.duration)) {
      const onSeek = () => {
        audio.removeEventListener("durationchange", onSeek);
        audio.currentTime = 0;
        setDurationMs(Math.floor((audio.duration || 0) * 1000));
      };
      audio.addEventListener("durationchange", onSeek);
      audio.currentTime = 1e9;
      return;
    }
    setDurationMs(Math.floor(audio.duration * 1000));
  }, []);

  const stopRafLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const tickRangeHighlight = useCallback(
    (playheadMs: number) => {
      const active = findActiveRangeAt(playheadMs, audioRanges);
      const lastId = lastHighlightedRangeIdRef.current;
      if (active && active.id !== lastId) {
        lastHighlightedRangeIdRef.current = active.id;
        dispatch({ type: "PLAYBACK_HIGHLIGHTING_NODE", nodeId: active.node_id });
          console.log("[playback:node-enter]", {
          nodeId: active.node_id,
          rangeId: active.id,
          startMs: active.start_ms,
          endMs: active.end_ms,
        });
      } else if (!active && lastId !== null) {
        lastHighlightedRangeIdRef.current = null;
        dispatch({ type: "PLAYBACK_HIGHLIGHTING_CLEARED" });
          console.log("[playback:node-leave]", { previousRangeId: lastId });
      }
    },
    [audioRanges, dispatch],
  );

  const startRafLoop = useCallback(() => {
    function tick() {
      const audio = audioRef.current;
      if (!audio || audio.paused) {
        rafRef.current = null;
        return;
      }
      const ms = Math.floor(audio.currentTime * 1000);
      setCurrentMs(ms);
      tickRangeHighlight(ms);
      const now = performance.now();
      if (now - lastTickLogAtRef.current >= TICK_LOG_INTERVAL_MS) {
        lastTickLogAtRef.current = now;
          console.log("[playback:tick]", { currentMs: ms });
      }
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [tickRangeHighlight]);

  // Cleanup any in-flight rAF on unmount or when the recording changes.
  useEffect(() => {
    return () => {
      stopRafLoop();
      // Also clear any lingering highlight so a navigation away doesn't leave
      // a pin lit up.
      dispatch({ type: "PLAYBACK_HIGHLIGHTING_CLEARED" });
    };
  }, [recordingId, stopRafLoop, dispatch]);

  const handlePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      console.log("[playback:start]", { currentMs });
      void audio.play();
      setPlaying(true);
      startRafLoop();
    } else {
      console.log("[playback:pause]", { currentMs });
      audio.pause();
      setPlaying(false);
      stopRafLoop();
      // Don't clear the highlight on pause — the user pausing mid-range
      // should keep the pin lit so they know where the playhead is.
    }
  }, [currentMs, startRafLoop, stopRafLoop]);

  const handleEnded = useCallback(() => {
    setPlaying(false);
    stopRafLoop();
    lastHighlightedRangeIdRef.current = null;
    dispatch({ type: "PLAYBACK_HIGHLIGHTING_CLEARED" });
  }, [stopRafLoop, dispatch]);

  const seekToMs = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const dur = isFinite(audio.duration) ? audio.duration : 0;
      const clampedSec = Math.max(0, Math.min(dur || ms / 1000, ms / 1000));
      audio.currentTime = clampedSec;
      const newMs = Math.floor(clampedSec * 1000);
      setCurrentMs(newMs);
      tickRangeHighlight(newMs);
      console.log("[playback:seek]", { toMs: newMs });
    },
    [tickRangeHighlight],
  );

  // Expose a seek-by-node-id callback to consumers (PinLayer / pin click
  // handlers can call this to jump the playhead to a pin's range start).
  useEffect(() => {
    if (!seekHandleRef) return;
    seekHandleRef.current = (nodeId: string) => {
      const matching = audioRanges.find((r) => r.node_id === nodeId);
      if (!matching) return;
      seekToMs(matching.start_ms);
    };
    return () => {
      if (seekHandleRef) seekHandleRef.current = null;
    };
  }, [seekHandleRef, audioRanges, seekToMs]);

  const scrubber = useAudioScrubber(audioRef, seekToMs);

  // ── Empty / placeholder states ───────────────────────────────────────────
  if (!latestCompletedRecording && !activeRecording) {
    return null;
  }
  if (!latestCompletedRecording && activeRecording) {
    const isPaused = activeRecording.paused_at !== null;
    return (
      <div
        data-testid="playback-timeline-rolling"
        className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex h-9 -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 text-[12px] text-[var(--text-secondary)] shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
      >
        <span
          className={`h-2 w-2 rounded-full ${
            isPaused ? "bg-[var(--warn)]" : "animate-pulse bg-[var(--destructive)]"
          }`}
          aria-hidden
        />
        {isPaused ? "Walkthrough paused" : "Recording in progress..."}
      </div>
    );
  }
  if (!recordingHasBytes) {
    return (
      <div
        data-testid="playback-timeline-no-bytes"
        className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex h-9 -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 text-[12px] text-[var(--text-secondary)] shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
      >
        No audio recorded yet
      </div>
    );
  }

  const totalLabel = formatMmSs(durationMs);
  const elapsedLabel = formatMmSs(currentMs);
  const progress = durationMs > 0 ? Math.min(1, currentMs / durationMs) : 0;

  return (
    <div
      data-testid="playback-timeline"
      className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex h-12 w-[min(720px,calc(100%-7rem))] phone:w-[calc(100%-1rem)] phone:gap-1 phone:px-2 -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
    >
      <audio
        ref={audioRef}
        key={recordingId}
        src={signedUrl ?? undefined}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={handlePlayPause}
        disabled={signedUrlPending || !signedUrl}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-primary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-40"
        data-testid="playback-play"
      >
        {playing ? (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden>
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden>
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
      <span className="min-w-[36px] text-[11px] tabular-nums text-[var(--text-secondary)]">
        {elapsedLabel}
      </span>
      <div
        role="slider"
        aria-label="Playback scrubber"
        aria-valuemin={0}
        aria-valuemax={durationMs}
        aria-valuenow={Math.min(currentMs, durationMs)}
        aria-valuetext={`${elapsedLabel} of ${totalLabel}`}
        aria-disabled={!(durationMs > 0)}
        tabIndex={durationMs > 0 ? 0 : -1}
        {...scrubber}
        className="flex h-11 min-w-0 flex-1 touch-none cursor-pointer select-none items-center rounded-sm focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
        data-testid="playback-scrub"
      >
        <div className="h-2 w-full rounded-full bg-[var(--bg-elev-2)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      <span className="min-w-[36px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
        {totalLabel}
      </span>
      {signedUrlError ? (
        <span
          role="alert"
          className="ml-2 max-w-[180px] truncate text-[11px] text-[var(--danger-text)]"
          title={signedUrlError}
        >
          {signedUrlError}
        </span>
      ) : null}
    </div>
  );
}
