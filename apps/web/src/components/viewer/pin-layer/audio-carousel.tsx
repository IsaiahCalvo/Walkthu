"use client";
import { useRef, useState, useEffect, useTransition } from "react";
import {
  CAROUSEL_VIEWPORT_CLASS,
  CAROUSEL_CHEVRON_CLASS,
  CAROUSEL_CHEVRON_PREV_CLASS,
  CAROUSEL_CHEVRON_NEXT_CLASS,
  CAROUSEL_PAGINATION_CLASS,
  CAROUSEL_THUMB_DELETE_X_CLASS,
  AUDIO_PLAY_BTN_CLASS,
  AUDIO_SCRUB_BAR_CLASS,
  AUDIO_SCRUB_FILL_CLASS,
  AUDIO_DURATION_LABEL_CLASS,
} from "./carousel-styles";
import { formatDuration } from "./audio-recorder";
import { deleteAudioAction } from "@/app/actions";
import type { MediaRecord } from "@/lib/walkthroughs";

export type AudioCarouselProps = {
  items: MediaRecord[];
  thumbSize?: "compact" | "full";
  onDeleted?: (id: string) => void;
};

/**
 * Slide-deck carousel for audio items attached to a pin.
 *
 * - Same chevron + pagination chrome as MediaCarousel.
 * - Each item shows: custom play/pause button + scrub bar + elapsed/total label.
 * - Playback via a hidden <audio> element; scrub bar fills proportional to currentTime/duration.
 * - Hover × delete via deleteAudioAction.
 * - D-29: returns null when items is empty.
 */
export function AudioCarousel({ items, onDeleted }: AudioCarouselProps) {
  const [index, setIndex] = useState(0);
  const [, startDelete] = useTransition();

  if (items.length === 0) return null;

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
    <div data-testid="audio-carousel">
      <div className={CAROUSEL_VIEWPORT_CLASS}>
        {items.length > 1 && (
          <button
            type="button"
            aria-label="Previous audio"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={safeIndex === 0}
            className={`${CAROUSEL_CHEVRON_CLASS} ${CAROUSEL_CHEVRON_PREV_CLASS}`}
          >
            ‹
          </button>
        )}

        <div className="group relative flex-1 min-w-0">
          <AudioItem item={item} onDelete={handleDelete} />
        </div>

        {items.length > 1 && (
          <button
            type="button"
            aria-label="Next audio"
            onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
            disabled={safeIndex === items.length - 1}
            className={`${CAROUSEL_CHEVRON_CLASS} ${CAROUSEL_CHEVRON_NEXT_CLASS}`}
          >
            ›
          </button>
        )}
      </div>

      {items.length > 1 && (
        <div className={CAROUSEL_PAGINATION_CLASS}>
          {safeIndex + 1} / {items.length}
        </div>
      )}
    </div>
  );
}

/** Individual audio item with play/pause + scrub bar + duration label. */
function AudioItem({ item, onDelete }: { item: MediaRecord; onDelete: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);       // 0..1
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  // Stop playback when the item changes (index navigation).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setPlaying(false);
    setProgress(0);
    setCurrentMs(0);
  }, [item.id]);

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
      const dur = audio.duration || 0;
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
    setProgress(0);
    setCurrentMs(0);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  function handleLoadedMetadata() {
    const audio = audioRef.current;
    if (!audio) return;
    setDurationMs(Math.floor((audio.duration || 0) * 1000));
  }

  return (
    <div className="flex items-center gap-2 px-2 py-1 w-full">
      {/* Hidden native audio element — playback state is controlled via JS */}
      <audio
        ref={audioRef}
        src={item.signedUrl ?? ""}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        className="hidden"
        aria-hidden
      />

      {/* Play / Pause button */}
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={handlePlayPause}
        className={AUDIO_PLAY_BTN_CLASS}
      >
        {playing ? "■" : "▶"}
      </button>

      {/* Scrub bar — fills proportional to currentTime / duration */}
      <div className={AUDIO_SCRUB_BAR_CLASS} aria-hidden>
        <div
          className={AUDIO_SCRUB_FILL_CLASS}
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      {/* Duration label: elapsed / total */}
      <span className={AUDIO_DURATION_LABEL_CLASS}>
        {formatDuration(currentMs)}&nbsp;/&nbsp;{formatDuration(durationMs)}
      </span>

      {/* Hover × delete */}
      <button
        type="button"
        aria-label="Remove audio"
        title="Remove"
        onClick={onDelete}
        className={`${CAROUSEL_THUMB_DELETE_X_CLASS} static hidden group-hover:flex`}
      >
        ×
      </button>
    </div>
  );
}
