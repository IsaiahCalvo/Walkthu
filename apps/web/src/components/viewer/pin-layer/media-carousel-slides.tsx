"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import type { MediaRecord } from "@/lib/walkthroughs";
import { CAROUSEL_THUMB_DELETE_X_CLASS } from "./carousel-styles";
import type { PendingMediaUpload } from "./pin-state";
import { MissingPicture } from "./missing-picture";
import { useMediaLink } from "./use-media-link";
import { VideoMark } from "./video-mark";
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
  const { link, broken, tries, onError } = useMediaLink(item);
  const hide = broken ? { display: "none" } : undefined;

  const mediaNode = (
    <>
      {broken ? <MissingPicture video={isVideo} className={thumbClass} /> : null}
      {isImage && link && (
        <img
          key={`${item.id}:${tries}`}
          src={link}
          onError={onError}
          style={hide}
          alt=""
          className={thumbClass}
          loading="lazy"
          decoding="async"
        />
      )}
      {isVideo && link && (
        <video
          key={`${item.id}:${tries}`}
          src={link}
          onError={onError}
          style={hide}
          className={thumbClass}
          muted
          playsInline
          preload="metadata"
        />
      )}
      {isVideo && !broken ? <VideoMark /> : null}
    </>
  );

  return (
    <div key={item.id} className="group relative">
      <WalkthroughSessionBadge
        startedAt={item.createdDuringRecordingStartedAt}
        className="absolute left-1 top-1 z-10"
      />
      {onItemClick ? (
        <button
          type="button"
          onClick={() => onItemClick(safeIndex)}
          aria-label={isVideo ? "Open video" : "Open photo"}
          className="relative block w-full cursor-zoom-in border-0 bg-transparent p-0"
        >
          {mediaNode}
        </button>
      ) : (
        mediaNode
      )}

      {onDelete ? <MediaRemoveButton isVideo={isVideo} onNode={item.node_id !== null} onDelete={onDelete} /> : null}
    </div>
  );
}

function MediaRemoveButton({
  isVideo,
  onNode,
  onDelete,
}: {
  isVideo: boolean;
  /** False for the whole walkthrough's own photos and videos. */
  onNode: boolean;
  onDelete: () => void;
}) {
  // The app's own dialog: the box drawn inside the thumbnail wrapped
  // "Delete this photo?" onto three lines and its red button said "Confirm".
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  return (
    <>
      <button
        type="button"
        aria-label="Remove item"
        title="Remove"
        onClick={() => {
          void confirm({
            title: `Delete this ${isVideo ? "video" : "photo"}?`,
            message: `It is removed from this ${onNode ? "Node" : "walkthrough"} for everyone.`,
            confirmLabel: "Delete",
            danger: true,
          }).then((ok) => {
            if (ok) onDelete();
          });
        }}
        className={CAROUSEL_THUMB_DELETE_X_CLASS}
      >
        &times;
      </button>
      {confirmDialog}
    </>
  );
}

export function PendingMediaSlide({
  entry,
  thumbClass,
  savedUrl,
  savedOnNode = true,
  onRetry,
  onDismiss,
  onOpenSaved,
  onDeleteSaved,
}: {
  entry: PendingMediaUpload;
  thumbClass: string;
  /** The saved file. The server turns a HEIC into a JPEG, which this browser can show. */
  savedUrl?: string | null;
  savedOnNode?: boolean;
  onRetry?: (localId: string) => void;
  onDismiss?: (localId: string) => void;
  /** Once the file is saved, the preview opens and removes it like a saved item (#586). */
  onOpenSaved?: () => void;
  onDeleteSaved?: () => void;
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

  const thumb = (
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
          fallback={
            savedUrl && isPendingImage ? (
              <img src={savedUrl} alt="" className={thumbClass} decoding="async" />
            ) : (
              pendingFallback
            )
          }
          controls={!(isUploaded && onOpenSaved)}
        />
      ) : pendingFallback ? (
        pendingFallback
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--destructive)] text-[12px] font-semibold text-[var(--on-destructive)]"
        >
          !
        </span>
      )}
    </div>
  );

  return (
    <div
      className={`group relative${entry.status === "error" ? " flex flex-col items-center" : ""}`}
      data-testid="media-pending-slide"
      data-upload-status={entry.status}
    >
      {isUploaded && onOpenSaved ? (
        <button
          type="button"
          onClick={onOpenSaved}
          aria-label={isPendingVideo ? "Open video" : "Open photo"}
          className="relative block w-full cursor-zoom-in border-0 bg-transparent p-0"
        >
          {thumb}
        </button>
      ) : (
        thumb
      )}

      {isUploaded && onDeleteSaved ? (
        <MediaRemoveButton isVideo={isPendingVideo} onNode={savedOnNode} onDelete={onDeleteSaved} />
      ) : null}

      {isUploading && (
        <div role="status" className="mt-1 text-center text-[11px] text-[var(--text-secondary)]">
          Uploading {isPendingVideo ? "video" : "photo"}…
        </div>
      )}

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

      {/* Under the tile, not in it: 72px cut the reason off mid-word. */}
      {entry.status === "error" && (
        <p
          role="alert"
          className="mx-auto mt-1 max-w-[180px] text-center text-[11px] leading-tight text-[var(--danger-text)]"
        >
          {entry.error ?? "Upload failed"}
        </p>
      )}

      {entry.status === "error" && (
        <div className="mt-1 flex items-center justify-center gap-1">
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(entry.localId)}
              className="relative rounded bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-3 pointer-coarse:after:content-['']"
              data-testid="media-pending-retry"
            >
              Try again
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
  controls = true,
}: {
  file: File;
  kind: PendingMediaUpload["kind"];
  thumbClass: string;
  fallback: ReactNode;
  controls?: boolean;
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
      controls={controls}
      preload="metadata"
      onError={() => setPreviewFailed(true)}
    />
  );
}
