"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadWalkthroughMedia } from "@/lib/pin-media";
import type { MediaRecord } from "@/lib/walkthroughs";
import { useIsReadonly } from "../viewer-mode";
import type { PendingMediaUpload } from "./pin-state";
import { MediaCarousel } from "./media-carousel";
import { MediaLightbox } from "./media-lightbox";

const MAX_MEDIA_FILES = 10;

export type GlobalWorkspaceMediaTabProps = {
  walkthroughId: string;
  globalMedia: MediaRecord[];
};

export function GlobalWorkspaceMediaTab({
  walkthroughId,
  globalMedia,
}: GlobalWorkspaceMediaTabProps) {
  const isReadonly = useIsReadonly();
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [pendingMediaUploads, setPendingMediaUploads] = useState<PendingMediaUpload[]>([]);
  const [confirmedMedia, setConfirmedMedia] = useState<MediaRecord[]>([]);
  const [deletedMediaIds, setDeletedMediaIds] = useState<Set<string>>(() => new Set());
  // Undo/redo of a walkthrough-wide media delete.
  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.globalMedia.visibility",
        ({ detail }) => {
          if (!detail || detail.walkthroughId !== walkthroughId) return;
          setDeletedMediaIds((prev) => {
            const next = new Set(prev);
            if (detail.deleted) next.add(detail.mediaId);
            else next.delete(detail.mediaId);
            return next;
          });
        },
      ),
    [walkthroughId],
  );
  const [mediaLightboxIndex, setMediaLightboxIndex] = useState<number | null>(null);
  const visibleGlobalMedia = useMemo(() => {
    const base = globalMedia.filter((item) => !deletedMediaIds.has(item.id));
    const seen = new Set(base.map((item) => item.id));
    const additions = confirmedMedia.filter(
      (item) => !seen.has(item.id) && !deletedMediaIds.has(item.id),
    );
    return [...base, ...additions];
  }, [confirmedMedia, deletedMediaIds, globalMedia]);

  function setMediaPending(localId: string, patch: Partial<PendingMediaUpload>) {
    setPendingMediaUploads((prev) =>
      prev.map((entry) => (entry.localId === localId ? { ...entry, ...patch } : entry)),
    );
  }

  function uploadMediaFile(localId: string, file: File, kind: "photo" | "video") {
    void (async () => {
      const result = await uploadWalkthroughMedia({ walkthroughId, file });
      if (!result.ok) {
        setMediaPending(localId, { status: "error", error: result.reason });
        return;
      }

      const urlResult = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.mediaAssetId,
      });
      if (!urlResult.ok) {
        setMediaPending(localId, { status: "error", error: urlResult.reason });
        return;
      }

      const record: MediaRecord = {
        id: result.mediaAssetId,
        kind,
        node_id: null,
        captured_at_ms: Date.now(),
        storage_path: "",
        created_during_recording_id: result.createdDuringRecordingId,
        createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
        signedUrl: urlResult.signedReadUrl,
      };
      setConfirmedMedia((prev) => [...prev, record]);
      setPendingMediaUploads((prev) =>
        prev.filter((entry) => entry.localId !== localId),
      );
    })();
  }

  function onMediaFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    event.target.value = "";
    for (const file of files) {
      const kind = file.type.startsWith("video/") ? "video" : "photo";
      const localId = `global-${walkthroughId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setPendingMediaUploads((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          kind,
          status: "uploading",
          file,
        },
      ]);
      uploadMediaFile(localId, file, kind);
    }
  }

  function retryMediaUpload(localId: string) {
    const entry = pendingMediaUploads.find((item) => item.localId === localId);
    if (!entry?.file) return;
    setMediaPending(localId, { status: "uploading", error: undefined });
    uploadMediaFile(localId, entry.file, entry.kind);
  }

  return (
    <>
      <div className="flex flex-col gap-3 p-3">
        {isReadonly ? null : (
          <>
            <button
              type="button"
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-[2px] border border-[var(--edge)] px-2 text-[12px] font-medium text-[var(--text-primary)]"
              onClick={() => mediaInputRef.current?.click()}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add photos or video
            </button>
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={onMediaFilesSelected}
              className="hidden"
              aria-hidden
            />
          </>
        )}

        {visibleGlobalMedia.length > 0 || pendingMediaUploads.length > 0 ? (
          <section className="rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
            <div className="mb-3 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Media
            </div>
            <MediaCarousel
              items={visibleGlobalMedia}
              thumbSize="full"
              pendingUploads={pendingMediaUploads}
              onItemClick={(index) => setMediaLightboxIndex(index)}
              onDeleted={(mediaId) => {
                setDeletedMediaIds((prev) => {
                  const next = new Set(prev);
                  next.add(mediaId);
                  return next;
                });
              }}
              onRetryUpload={retryMediaUpload}
              onDismissUpload={(localId) =>
                setPendingMediaUploads((prev) =>
                  prev.filter((entry) => entry.localId !== localId),
                )
              }
            />
          </section>
        ) : (
          <div className="rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3 text-[12px] text-[var(--text-secondary)]">
            No photos or videos for the whole walkthrough yet.
          </div>
        )}
      </div>
      <MediaLightbox
        open={mediaLightboxIndex !== null}
        items={visibleGlobalMedia}
        initialIndex={mediaLightboxIndex ?? 0}
        onClose={() => setMediaLightboxIndex(null)}
      />
    </>
  );
}
