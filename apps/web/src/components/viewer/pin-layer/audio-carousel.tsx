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
  pendingAudio = null,
  recording,
  onDeleted,
  onPendingAudioUnavailable,
}: AudioCarouselProps) {
  const visibleItems = getVisibleAudioItems(items, pendingAudio?.mediaId);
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

  function handleDelete() {
    if (!item) return;
    // Optimistic — drop from the UI immediately so the click feels instant.
    // Server roundtrip continues in the background; if it fails we log a
    // warning (the soft-delete is best-effort idempotent so a retry on
    // next page load is fine).
    const targetId = item.id;
    const deletedRecord = item;
    onDeleted?.(targetId);
    if (safeIndex >= visibleItems.length - 1 && safeIndex > 0) {
      setIndex(safeIndex - 1);
    }
    startDelete(async () => {
      const result = await orUnreachable(deleteAudioAction({ audioId: targetId }));
      if (result.ok) recordMediaDelete(deletedRecord);
      if (!result.ok) {
        console.warn("[audio-carousel] delete failed", { id: targetId, reason: result.reason });
      }
    });
  }

  return (
    <div data-testid="audio-carousel" className="px-1">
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
          />
        ) : (
          <UploadingPlayer />
        )
      ) : (
        <AudioPlayer key={item.id} item={item} onDelete={isReadonly ? undefined : handleDelete} />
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
