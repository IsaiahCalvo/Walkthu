"use client";
import { useState, useTransition } from "react";
import { deleteAudioAction } from "@/app/actions/media-actions";
import { orUnreachable } from "@/lib/server-reach";
import { useIsReadonly } from "../viewer-mode";
import { useRecordMediaDelete } from "./use-media-history";
import type { MediaRecord } from "@/lib/walkthroughs";
import {
  getAudioCarouselPendingIndex,
  getAudioCarouselPendingKey,
  getAudioCarouselTotalCount,
  getIndexAfterPendingKeyChange,
  getNextAudioCarouselIndex,
  getPreviousAudioCarouselIndex,
  getSafeAudioCarouselIndex,
  getVisibleAudioItems,
  hasAudioCarouselPendingSlide,
  isAudioCarouselPendingSlide,
  type AudioCarouselPendingAudio,
} from "./audio-carousel-model";
import { AudioPlayer, RecordingPlayer, UploadingPlayer } from "./audio-carousel-players";

export type AudioCarouselProps = {
  items: MediaRecord[];
  thumbSize?: "compact" | "full";
  onDeleted?: (id: string) => void;
  pendingAudio?: (AudioCarouselPendingAudio & {
    fileName: string;
    url: string;
  }) | null;
  onPendingAudioUnavailable?: () => void;
  recording?: {
    elapsedMs: number;
    level: number;
    paused?: boolean;
    onPauseToggle?: () => void;
  };
  uploading?: boolean;
};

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
  pendingAudio: latestAudio = null,
  recording,
  onDeleted,
  onPendingAudioUnavailable,
}: AudioCarouselProps) {
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(new Set());
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pendingAudio =
    latestAudio?.mediaId && deletingIds.has(latestAudio.mediaId) ? null : latestAudio;
  // A clip just added plays from this device until the pop-up moves on. Once
  // it is saved, it can be deleted like any other.
  const savedPending = pendingAudio?.mediaId
    ? items.find((item) => item.id === pendingAudio.mediaId)
    : undefined;
  const visibleItems = getVisibleAudioItems(items, pendingAudio?.mediaId).filter(
    (item) => !deletingIds.has(item.id),
  );
  // Default to the LATEST item — most users want to play back the most
  // recently captured audio, not the oldest. Older items are reachable via
  // the prev arrow.
  const [index, setIndex] = useState(() => Math.max(0, visibleItems.length - 1));
  const [, startDelete] = useTransition();
  const recordMediaDelete = useRecordMediaDelete();
  const isReadonly = useIsReadonly();
  const pendingSlide = hasAudioCarouselPendingSlide({ recording, uploading, pendingAudio });
  const totalCount = getAudioCarouselTotalCount(visibleItems.length, pendingSlide);
  const pendingKey = getAudioCarouselPendingKey({ recording, uploading, pendingAudio });
  const [lastPendingKey, setLastPendingKey] = useState(pendingKey);

  if (pendingKey !== lastPendingKey) {
    setLastPendingKey(pendingKey);
    setIndex(getIndexAfterPendingKeyChange({ index, pendingSlide, totalCount }));
  }

  if (totalCount === 0) return null;

  const safeIndex = getSafeAudioCarouselIndex(index, totalCount);
  const pendingIndex = getAudioCarouselPendingIndex(visibleItems.length);
  const isPendingSlide = isAudioCarouselPendingSlide({
    pendingSlide,
    safeIndex,
    visibleItemCount: pendingIndex,
  });
  const item = visibleItems[safeIndex];

  function handleDelete(record: MediaRecord) {
    // Gone from the pop-up at once, and back with a message if the save
    // fails, as a photo's delete does (media-carousel.tsx).
    setDeleteError(null);
    setDeletingIds((prev) => new Set(prev).add(record.id));
    if (safeIndex >= totalCount - 1 && safeIndex > 0) setIndex(safeIndex - 1);
    startDelete(async () => {
      const result = await orUnreachable(deleteAudioAction({ audioId: record.id }));
      if (result.ok) {
        if (record.id === latestAudio?.mediaId) onPendingAudioUnavailable?.();
        onDeleted?.(record.id);
        recordMediaDelete(record);
      } else {
        setIndex(safeIndex);
        setDeleteError("Couldn’t delete the audio. Check the connection and try again.");
      }
      // Also after a success: Undo brings the same clip back.
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
    });
  }

  return (
    <div data-testid="audio-carousel" className="px-1">
      {deleteError ? (
        <p role="alert" className="m-0 text-center text-[11px] text-[var(--danger-text)]">
          {deleteError}
        </p>
      ) : null}
      {isPendingSlide ? (
        recording ? (
          <RecordingPlayer
            elapsedMs={recording.elapsedMs}
            level={recording.level}
            paused={recording.paused ?? false}
            onPauseToggle={recording.onPauseToggle}
          />
        ) : pendingAudio ? (
          <AudioPlayer
            item={{
              id: pendingAudio.id,
              kind: "audio",
              node_id: null,
              captured_at_ms: 0,
              storage_path: "",
              signedUrl: pendingAudio.url,
            }}
            onSourceUnavailable={onPendingAudioUnavailable}
            onDelete={savedPending && !isReadonly ? () => handleDelete(savedPending) : undefined}
          />
        ) : (
          <UploadingPlayer />
        )
      ) : (
        <AudioPlayer key={item.id} item={item} onDelete={isReadonly ? undefined : () => handleDelete(item)} />
      )}

      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous audio"
          disabled={safeIndex === 0}
          onClick={() => setIndex((i) => getPreviousAudioCarouselIndex(i))}
          className="inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          &lsaquo;
        </button>
        <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
          {safeIndex + 1} / {totalCount}
        </span>
        <button
          type="button"
          aria-label="Next audio"
          disabled={safeIndex === totalCount - 1}
          onClick={() => setIndex((i) => getNextAudioCarouselIndex(i, totalCount))}
          className="inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          &rsaquo;
        </button>
      </div>
    </div>
  );
}
