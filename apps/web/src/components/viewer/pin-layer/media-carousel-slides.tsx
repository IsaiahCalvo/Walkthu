"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { MediaRecord } from "@/lib/walkthroughs";
import { CAROUSEL_THUMB_DELETE_X_CLASS } from "./carousel-styles";
import type { PendingMediaUpload } from "./pin-state";
import { WalkthroughSessionBadge } from "./walkthrough-session-badge";

export function RealMediaSlide({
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
  onDelete?: () => void;
}) {
  const isImage = item.kind === "photo";
  const isVideo = item.kind === "video";
  const [confirmOpen, setConfirmOpen] = useState(false);

  const mediaNode = (
    <>
      {isImage && (
        // eslint-disable-next-line @next/next/no-img-element -- media assets use signed runtime URLs.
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

      {onDelete ? (
        <button
          type="button"
          aria-label="Remove item"
          title="Remove"
          onClick={() => setConfirmOpen(true)}
          className={CAROUSEL_THUMB_DELETE_X_CLASS}
        >
          &times;
        </button>
      ) : null}

      {confirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            isVideo ? "Delete video confirmation" : "Delete photo confirmation"
          }
          className="absolute inset-0 z-10 flex flex-col justify-center gap-3 rounded-md bg-[var(--surface-card)] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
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
                onDelete?.();
              }}
              className="rounded bg-[var(--destructive)] px-3 py-1 text-[11px] font-medium text-[var(--on-destructive)] hover:brightness-110"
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

export function PendingMediaSlide({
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
  const isWaiting = entry.status === "waiting";
  const isPendingImage = entry.kind === "photo";
  const isPendingVideo = entry.kind === "video";
  const pendingFallback = isUploading ? (
    <>
      <span
        aria-hidden="true"
        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--text-secondary)] border-t-transparent"
      />
      <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--text-secondary)]">
        {entry.fileName}
      </span>
    </>
  ) : isUploaded || isWaiting ? (
    <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--text-secondary)]">
      {entry.fileName}
    </span>
  ) : null;

  return (
    <div
      className="group relative"
      data-testid="media-pending-slide"
      data-upload-status={entry.status}
    >
      <div
        className={`${thumbClass} flex flex-col items-center justify-center gap-1 px-1 text-center`}
      >
        {(isUploading || isUploaded || isWaiting) &&
        entry.file &&
        (isPendingImage || isPendingVideo) ? (
          <PendingMediaPreview
            key={`${entry.localId}:${entry.file.name}:${entry.file.size}:${entry.file.lastModified}`}
            file={entry.file}
            kind={entry.kind}
            thumbClass={thumbClass}
            fallback={pendingFallback}
          />
        ) : pendingFallback ? (
          pendingFallback
        ) : (
          <>
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--destructive)] text-[12px] font-semibold text-[var(--on-destructive)]"
            >
              !
            </span>
            <span className="line-clamp-2 break-all text-[10px] leading-tight text-[var(--danger-text)]">
              {entry.error ?? "Upload failed"}
            </span>
          </>
        )}
      </div>

      {isWaiting && (
        <div className="mt-1 flex flex-col items-center gap-1" data-testid="media-pending-waiting">
          <span className="text-center text-[10px] leading-tight text-[var(--text-secondary)]">
            Waiting to upload
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={() => onDismiss(entry.localId)}
              className="rounded px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
              data-testid="media-pending-remove"
            >
              Remove
            </button>
          )}
        </div>
      )}

      {entry.status === "error" && (
        <div className="mt-1 flex items-center justify-center gap-1">
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(entry.localId)}
              className="rounded bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--on-accent)] hover:brightness-110"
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

function PendingMediaPreview({
  file,
  kind,
  thumbClass,
  fallback,
}: {
  file: File;
  kind: PendingMediaUpload["kind"];
  thumbClass: string;
  fallback: ReactNode;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);
  const localUrl = useMemo(() => {
    try {
      return URL.createObjectURL(file);
    } catch {
      return null;
    }
  }, [file]);

  useEffect(() => {
    return () => {
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [localUrl]);

  if (!localUrl || previewFailed) return <>{fallback}</>;

  if (kind === "photo") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- pending previews are blob URLs.
      <img
        src={localUrl}
        alt=""
        className={thumbClass}
        loading="eager"
        decoding="async"
        onError={() => setPreviewFailed(true)}
      />
    );
  }

  return (
    <video
      src={localUrl}
      className={thumbClass}
      muted
      playsInline
      controls
      preload="metadata"
      onError={() => setPreviewFailed(true)}
    />
  );
}
