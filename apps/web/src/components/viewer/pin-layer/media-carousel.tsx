"use client";
import { useEffect, useState, useTransition } from "react";
import { CAROUSEL_THUMB_FULL_CLASS } from "./carousel-styles";
import { deleteMediaAction } from "@/app/actions/media-actions";
import { useRecordMediaDelete } from "./use-media-history";
import { orUnreachable } from "@/lib/server-reach";
import type { MediaRecord } from "@/lib/walkthroughs";
import { useIsReadonly } from "../viewer-mode";
import {
  getInitialMediaCarouselIndex,
  getLatestPendingMediaCarouselIndex,
  getMediaCarouselIndexAfterDelete,
  getMediaCarouselTotalCount,
  getNextMediaCarouselIndex,
  getPendingMediaUploadIndex,
  getPreviousMediaCarouselIndex,
  getSafeMediaCarouselIndex,
  getVisibleMediaItems,
  isMediaCarouselPendingSlide,
} from "./media-carousel-model";
import { PendingMediaSlide, RealMediaSlide } from "./media-carousel-slides";
import type { PendingMediaUpload } from "./pin-state";

export type MediaCarouselProps = {
  items: MediaRecord[];
  thumbSize: "compact" | "full";
  onDeleted?: (id: string) => void;
  onItemClick?: (index: number) => void;
  // 03.5-09l: in-flight uploads rendered as synthetic slides at indexes
  // [items.length .. items.length + pendingUploads.length - 1]. Mirrors the
  // audio-carousel "in-carousel uploading slide" pattern so concurrent uploads
  // don't push the carousel down with stacked status rows. Default [].
  pendingUploads?: ReadonlyArray<PendingMediaUpload>;
  onRetryUpload?: (localId: string) => void;
  onDismissUpload?: (localId: string) => void;
};

export function MediaCarousel({
  items,
  thumbSize,
  onDeleted,
  onItemClick,
  pendingUploads = [],
  onRetryUpload,
  onDismissUpload,
}: MediaCarouselProps) {
  const isReadonly = useIsReadonly();
  // Being deleted: out of sight at once, and back if the server says no.
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const visibleItems = getVisibleMediaItems(items, pendingUploads).filter(
    (media) => !deletingIds.has(media.id),
  );
  // Default to the LATEST item — most users want to see the freshest photo
  // or video, not the oldest. Older items remain reachable via prev arrow.
  const [index, setIndex] = useState(() =>
    getInitialMediaCarouselIndex(visibleItems.length),
  );
  const [, startDelete] = useTransition();
  const recordMediaDelete = useRecordMediaDelete();

  const totalCount = getMediaCarouselTotalCount(
    visibleItems.length,
    pendingUploads.length,
  );
  const safeIndex = getSafeMediaCarouselIndex(index, totalCount);
  const isPendingSlide = isMediaCarouselPendingSlide({
    safeIndex,
    visibleItemCount: visibleItems.length,
  });
  const item = !isPendingSlide ? visibleItems[safeIndex] : undefined;
  const pendingEntry = isPendingSlide
    ? pendingUploads[
        getPendingMediaUploadIndex({
          safeIndex,
          visibleItemCount: visibleItems.length,
        })
      ]
    : undefined;

  const thumbClass =
    thumbSize === "compact"
      ? "h-[72px] w-[72px] rounded-md object-cover bg-[var(--surface-section)]"
      : CAROUSEL_THUMB_FULL_CLASS;

  // Auto-jump to the latest pending slide whenever pendingUploads grows. Mirrors
  // audio-carousel's "always show the in-flight item" behavior — when the user
  // drops 5 photos in, they want to see those 5 uploading, not the 2 they had
  // before. Fires only on count change, so manual scrolling within existing
  // items isn't yanked.
  const pendingCount = pendingUploads.length;
  useEffect(() => {
    if (pendingCount === 0) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setIndex(
          getLatestPendingMediaCarouselIndex({
            visibleItemCount: visibleItems.length,
            pendingUploadCount: pendingCount,
          }),
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pendingCount, visibleItems.length]);

  useEffect(() => {
    for (const preloadIndex of [safeIndex - 1, safeIndex, safeIndex + 1]) {
      const media = visibleItems[preloadIndex];
      if (!media?.signedUrl || media.kind !== "photo") continue;
      const img = new Image();
      img.decoding = "async";
      img.src = media.signedUrl;
    }
  }, [visibleItems, safeIndex]);

  if (totalCount === 0) return null;

  // A finished upload keeps its local preview so the picture doesn't reload,
  // and the saved record stays hidden behind it. The preview then stands in
  // for the saved record: it opens and removes it (#586).
  const savedBehindPending =
    pendingEntry?.status === "uploaded" && pendingEntry.mediaId
      ? items.find((media) => media.id === pendingEntry.mediaId)
      : undefined;
  const savedBehindPendingIndex = savedBehindPending
    ? items.indexOf(savedBehindPending)
    : -1;

  function handleDelete() {
    if (!item) return;
    deleteRecord(item);
  }

  function handleDeleteSavedBehindPending() {
    if (!savedBehindPending || !pendingEntry) return;
    onDismissUpload?.(pendingEntry.localId);
    deleteRecord(savedBehindPending);
  }

  function deleteRecord(record: MediaRecord) {
    setDeleteError(null);
    setDeletingIds((prev) => new Set(prev).add(record.id));
    const nextIndex = getMediaCarouselIndexAfterDelete({
      safeIndex,
      visibleItemCount: visibleItems.length,
    });
    if (nextIndex !== safeIndex) {
      setIndex(nextIndex);
    }
    startDelete(async () => {
      const result = await orUnreachable(deleteMediaAction({ mediaAssetId: record.id }));
      if (result.ok) {
        onDeleted?.(record.id);
        recordMediaDelete(record);
      } else {
        setIndex(items.indexOf(record));
        setDeleteError(
          `Couldn’t delete the ${record.kind === "video" ? "video" : "photo"}. Check the connection and try again.`,
        );
      }
      // Also after a success: Undo brings the same item back.
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
    });
  }

  return (
    <div data-testid="media-carousel" className="-my-[10px] w-full py-0">
      {deleteError ? (
        <p role="alert" className="mb-1 text-center text-[11px] leading-tight text-[var(--danger-text)]">
          {deleteError}
        </p>
      ) : null}
      <div className="relative flex items-center justify-center">
        {isPendingSlide && pendingEntry ? (
          <PendingMediaSlide
            entry={pendingEntry}
            thumbClass={thumbClass}
            savedUrl={savedBehindPending?.signedUrl}
            savedOnNode={savedBehindPending?.node_id !== null}
            onRetry={onRetryUpload}
            onDismiss={onDismissUpload}
            onOpenSaved={
              savedBehindPending && onItemClick
                ? () => onItemClick(savedBehindPendingIndex)
                : undefined
            }
            onDeleteSaved={
              savedBehindPending && !isReadonly
                ? handleDeleteSavedBehindPending
                : undefined
            }
          />
        ) : item ? (
          <RealMediaSlide
            item={item}
            thumbClass={thumbClass}
            safeIndex={items.indexOf(item)}
            onItemClick={onItemClick}
            onDelete={isReadonly ? undefined : handleDelete}
          />
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous item"
          disabled={safeIndex === 0}
          onClick={() => {
            setDeleteError(null);
            setIndex((i) => getPreviousMediaCarouselIndex(i));
          }}
          className="inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          &lsaquo;
        </button>
        <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
          {safeIndex + 1} / {totalCount}
        </span>
        <button
          type="button"
          aria-label="Next item"
          disabled={safeIndex === totalCount - 1}
          onClick={() => {
            setDeleteError(null);
            setIndex((i) => getNextMediaCarouselIndex(i, totalCount));
          }}
          className="inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          &rsaquo;
        </button>
      </div>
    </div>
  );
}
