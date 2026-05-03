"use client";
import { useEffect, useState, useTransition } from "react";
import {
  CAROUSEL_THUMB_FULL_CLASS,
  CAROUSEL_THUMB_DELETE_X_CLASS,
} from "./carousel-styles";
import { deleteMediaAction } from "@/app/actions";
import type { MediaRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload } from "./pin-state";
import { WalkthroughSessionBadge } from "./walkthrough-session-badge";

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
  const visibleItems = items.filter((item) => !pendingUploads.some((u) => u.mediaId === item.id));
  // Default to the LATEST item — most users want to see the freshest photo
  // or video, not the oldest. Older items remain reachable via prev arrow.
  const [index, setIndex] = useState(() => Math.max(0, visibleItems.length - 1));
  const [, startDelete] = useTransition();

  const totalCount = visibleItems.length + pendingUploads.length;
  const safeIndex = totalCount > 0 ? Math.min(index, totalCount - 1) : 0;
  const isPendingSlide = safeIndex >= visibleItems.length;
  const item = !isPendingSlide ? visibleItems[safeIndex] : undefined;
  const pendingEntry = isPendingSlide
    ? pendingUploads[safeIndex - visibleItems.length]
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
    if (pendingCount > 0) setIndex(visibleItems.length + pendingCount - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCount]);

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

  function handleDelete() {
    if (!item) return;
    // Optimistic — drop from the UI immediately so the click feels instant.
    const targetId = item.id;
    onDeleted?.(targetId);
    if (safeIndex >= visibleItems.length - 1 && safeIndex > 0) {
      setIndex(safeIndex - 1);
    }
    startDelete(async () => {
      const result = await deleteMediaAction({ mediaAssetId: targetId });
      if (!result.ok) {
        console.warn("[media-carousel] delete failed", { id: targetId, reason: result.reason });
      }
    });
  }

  return (
    <div data-testid="media-carousel" className="-my-[10px] w-full py-0">
      <div className="relative flex items-center justify-center">
        {isPendingSlide && pendingEntry ? (
          <PendingMediaSlide
            entry={pendingEntry}
            thumbClass={thumbClass}
            onRetry={onRetryUpload}
            onDismiss={onDismissUpload}
          />
        ) : item ? (
          <RealMediaSlide
            item={item}
            thumbClass={thumbClass}
            safeIndex={safeIndex}
            onItemClick={onItemClick}
            onDelete={handleDelete}
          />
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous item"
          disabled={safeIndex === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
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
          onClick={() => setIndex((i) => Math.min(totalCount - 1, i + 1))}
          className="inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          &rsaquo;
        </button>
      </div>
    </div>
  );
}

function RealMediaSlide({
  item,
  thumbClass,
  safeIndex,
  onItemClick,
  onDelete,
}: {
  item: MediaRecord;
  thumbClass: string;
  safeIndex: number;
  onItemClick?: (index: number) => void;
  onDelete: () => void;
}) {
  const isImage = item.kind === "photo";
  const isVideo = item.kind === "video";
  // Match the audio carousel's confirm-then-delete UX so a misclick on the
  // X doesn't permanently remove the photo / video.
  const [confirmOpen, setConfirmOpen] = useState(false);

  const mediaNode = (
    <>
      {isImage && (
        <img
          key={item.id}
          src={item.signedUrl ?? ""}
          alt=""
          className={thumbClass}
          loading="eager"
          decoding="async"
        />
      )}
      {isVideo && (
        <video
          src={item.signedUrl ?? ""}
          className={thumbClass}
          muted
          playsInline
          preload="metadata"
        />
      )}
    </>
  );

  return (
    <div key={item.id} className="group relative">
      <WalkthroughSessionBadge
        startedAt={item.createdDuringRecordingStartedAt}
        className="absolute right-5 top-0.5 z-10"
      />
      {onItemClick ? (
        <button
          type="button"
          onClick={() => onItemClick(safeIndex)}
          aria-label={isVideo ? "Open video" : "Open photo"}
          className="block cursor-zoom-in border-0 bg-transparent p-0"
        >
          {mediaNode}
        </button>
      ) : (
        mediaNode
      )}

      <button
        type="button"
        aria-label="Remove item"
        title="Remove"
        onClick={() => setConfirmOpen(true)}
        className={CAROUSEL_THUMB_DELETE_X_CLASS}
      >
        &times;
      </button>

      {confirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isVideo ? "Delete video confirmation" : "Delete photo confirmation"}
          className="absolute inset-0 z-10 flex flex-col justify-center gap-3 rounded-md bg-[var(--surface-card,#1f2430)] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
          data-testid="media-delete-confirm"
        >
          <p className="m-0 text-center text-[13px] font-medium text-[var(--text-primary)]">
            Delete this {isVideo ? "video" : "photo"}?
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded px-3 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmOpen(false);
                onDelete();
              }}
              className="rounded bg-[var(--accent-danger,#dc2626)] px-3 py-1 text-[11px] font-medium text-white hover:brightness-110"
              data-testid="media-delete-confirm-button"
            >
              Confirm
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// 03.5-09l: synthetic slide for an in-flight (or failed) upload. Same outer
// dimensions as a real thumb so the carousel chrome doesn't reflow when an
// upload settles into a real photo.
function PendingMediaSlide({
  entry,
  thumbClass,
  onRetry,
  onDismiss,
}: {
  entry: PendingMediaUpload;
  thumbClass: string;
  onRetry?: (localId: string) => void;
  onDismiss?: (localId: string) => void;
}) {
  const isUploading = entry.status === "uploading";
  const isUploaded = entry.status === "uploaded";
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const isPendingImage = entry.kind === "photo";
  const isPendingVideo = entry.kind === "video";

  useEffect(() => {
    if (!entry.file) {
      setLocalUrl(null);
      return;
    }
    try {
      const url = URL.createObjectURL(entry.file);
      setLocalUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setLocalUrl(null);
    }
  }, [entry.file]);

  return (
    <div
      className="group relative"
      data-testid="media-pending-slide"
      data-upload-status={entry.status}
    >
      <div
        className={`${thumbClass} flex flex-col items-center justify-center gap-1 px-1 text-center`}
      >
        {(isUploading || isUploaded) && localUrl && isPendingImage ? (
          <img
            src={localUrl}
            alt=""
            className={thumbClass}
            loading="eager"
            decoding="async"
            onError={() => setLocalUrl(null)}
          />
        ) : (isUploading || isUploaded) && localUrl && isPendingVideo ? (
          <video
            src={localUrl}
            className={thumbClass}
            muted
            playsInline
            controls
            preload="metadata"
            onError={() => setLocalUrl(null)}
          />
        ) : isUploading ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--text-secondary)] border-t-transparent"
            />
            <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--text-secondary)]">
              {entry.fileName}
            </span>
          </>
        ) : isUploaded ? (
          <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--text-secondary)]">
            {entry.fileName}
          </span>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-danger,#dc2626)] text-[12px] font-semibold text-white"
            >
              !
            </span>
            <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--accent-danger,#dc2626)]">
              {entry.error ?? "Upload failed"}
            </span>
          </>
        )}
      </div>

      {entry.status === "error" && (
        <div className="mt-1 flex items-center justify-center gap-1">
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(entry.localId)}
              className="rounded bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-white hover:brightness-110"
              data-testid="media-pending-retry"
            >
              Retry
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={() => onDismiss(entry.localId)}
              className="rounded px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
              data-testid="media-pending-dismiss"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  );
}
