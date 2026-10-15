"use client";

import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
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
  active?: boolean;
};

export const GlobalWorkspaceMediaTab = memo(function GlobalWorkspaceMediaTab({
  walkthroughId,
  globalMedia,
  active = true,
}: GlobalWorkspaceMediaTabProps) {
  const isReadonly = useIsReadonly();
  const mediaRootRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [pendingMediaUploads, setPendingMediaUploads] = useState<PendingMediaUpload[]>([]);
  const [confirmedMedia, setConfirmedMedia] = useState<MediaRecord[]>([]);
  const [deletedMediaIds, setDeletedMediaIds] = useState<Set<string>>(() => new Set());
  const [mediaLightboxIndex, setMediaLightboxIndex] = useState<number | null>(null);
  const visibleGlobalMedia = useMemo(() => {
    const base = globalMedia.filter((item) => !deletedMediaIds.has(item.id));
    const seen = new Set(base.map((item) => item.id));
    const additions = confirmedMedia.filter(
      (item) => !seen.has(item.id) && !deletedMediaIds.has(item.id),
    );
    return [...base, ...additions];
  }, [confirmedMedia, deletedMediaIds, globalMedia]);

  // Reset during the hidden render so a quick reopen cannot restore the dialog.
  if (!active && mediaLightboxIndex !== null) {
    setMediaLightboxIndex(null);
  }

  useEffect(() => {
    if (active) return;
    const mediaElements = mediaRootRef.current?.querySelectorAll<HTMLMediaElement>("video, audio");
    for (const media of mediaElements ?? []) {
      media.pause();
    }
  }, [active]);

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
      <div ref={mediaRootRef} className="flex flex-col gap-3 p-3">
        {isReadonly ? null : (
          <>
            <button
              type="button"
              className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
              onClick={() => mediaInputRef.current?.click()}
            >
              Add media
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
            No global media yet.
          </div>
        )}
      </div>
      {active && mediaLightboxIndex !== null ? (
        <MediaLightbox
          open
          items={visibleGlobalMedia}
          initialIndex={mediaLightboxIndex}
          onClose={() => setMediaLightboxIndex(null)}
        />
      ) : null}
    </>
  );
});
