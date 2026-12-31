"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { MEDIA_TILE_COMPACT_CLASS, MEDIA_TILE_FULL_CLASS } from "./carousel-styles";
import { deleteMediaAction } from "@/app/actions/media-actions";
import { useRecordMediaDelete } from "./use-media-history";
import { orUnreachable } from "@/lib/server-reach";
import type { MediaRecord } from "@/lib/walkthroughs";
import { useIsReadonly } from "../viewer-mode";
import { getVisibleMediaItems } from "./media-carousel-model";
import { PendingMediaSlide, RealMediaSlide } from "./media-carousel-slides";
import type { PendingMediaUpload } from "./pin-state";

export type MediaCarouselProps = {
  items: MediaRecord[];
  thumbSize: "compact" | "full";
  onDeleted?: (id: string) => void;
  onItemClick?: (index: number) => void;
  /** Files on their way up, shown as tiles after the saved ones. */
  pendingUploads?: ReadonlyArray<PendingMediaUpload>;
  onRetryUpload?: (localId: string) => void;
  onDismissUpload?: (localId: string) => void;
};

/**
 * Every photo and video at once, three to a row in a panel and 72px tiles in
 * the Node pop-up. A press opens the viewer. It showed one 80px picture at a
 * time behind two arrows (KAL-1076).
 */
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
  const [, startDelete] = useTransition();
  const recordMediaDelete = useRecordMediaDelete();
  const compact = thumbSize === "compact";
  const thumbClass = compact ? MEDIA_TILE_COMPACT_CLASS : MEDIA_TILE_FULL_CLASS;

  // A file just added comes into sight, even under a long list of photos.
  const lastPendingRef = useRef<HTMLLIElement>(null);
  const pendingCount = pendingUploads.length;
  const shownPendingCount = useRef(0);
  useEffect(() => {
    const grew = pendingCount > shownPendingCount.current;
    shownPendingCount.current = pendingCount;
    if (grew) lastPendingRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [pendingCount]);

  if (visibleItems.length + pendingCount === 0 && !deleteError) return null;

  function deleteRecord(record: MediaRecord) {
    setDeleteError(null);
    setDeletingIds((prev) => new Set(prev).add(record.id));
    startDelete(async () => {
      const result = await orUnreachable(deleteMediaAction({ mediaAssetId: record.id }));
      if (result.ok) {
        onDeleted?.(record.id);
        recordMediaDelete(record);
      } else {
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
    <div data-testid="media-carousel" className="w-full">
      {deleteError ? (
        <p role="alert" className="mb-2 text-center text-[11px] leading-tight text-[var(--danger-text)]">
          {deleteError}
        </p>
      ) : null}
      <ul className={compact ? "flex flex-wrap justify-center gap-2" : "grid grid-cols-3 gap-2"}>
        {visibleItems.map((item) => (
          <li key={item.id} className="min-w-0">
            <RealMediaSlide
              item={item}
              thumbClass={thumbClass}
              safeIndex={items.indexOf(item)}
              onItemClick={onItemClick}
              onDelete={isReadonly ? undefined : () => deleteRecord(item)}
            />
          </li>
        ))}
        {pendingUploads.map((entry, at) => {
          // A finished upload keeps its local preview so the picture doesn't
          // reload, and the saved record stays hidden behind it. The preview
          // then stands in for the saved record: it opens and removes it (#586).
          const saved =
            entry.status === "uploaded" && entry.mediaId
              ? items.find((media) => media.id === entry.mediaId && !deletingIds.has(media.id))
              : undefined;
          return (
            <li
              key={entry.localId}
              ref={at === pendingCount - 1 ? lastPendingRef : undefined}
              // The reason a file failed needs a whole row to read.
              className={entry.status === "error" ? (compact ? "w-full" : "col-span-full") : "min-w-0"}
            >
              <PendingMediaSlide
                entry={entry}
                thumbClass={entry.status === "error" ? MEDIA_TILE_COMPACT_CLASS : thumbClass}
                savedUrl={saved?.signedUrl}
                savedOnNode={saved?.node_id !== null}
                onRetry={onRetryUpload}
                onDismiss={onDismissUpload}
                onOpenSaved={saved && onItemClick ? () => onItemClick(items.indexOf(saved)) : undefined}
                onDeleteSaved={
                  saved && !isReadonly
                    ? () => {
                        onDismissUpload?.(entry.localId);
                        deleteRecord(saved);
                      }
                    : undefined
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
