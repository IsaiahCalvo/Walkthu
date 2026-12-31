"use client";

import { PanelEmptyLine } from "./panel-empty-line";
import { MediaFileInput } from "./media-file-input";
import { useMediaDrop } from "./use-media-drop";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { dropPendingMedia, hearMediaGone } from "@/lib/pending-media";
import type { MediaRecord } from "@/lib/walkthroughs";
import {
  deletedGlobalMediaIds,
  flushPendingGlobalMedia,
  listPendingGlobalMedia,
  onGlobalMediaSettled,
  rememberGlobalMediaVisibility,
  rememberUploadedGlobalMedia,
  uploadedGlobalMedia,
  uploadOrKeepGlobalMedia,
} from "./global-media-outbox";
import { useIsReadonly } from "../viewer-mode";
import type { PendingMediaUpload } from "./pin-state";
import { MediaCarousel } from "./media-carousel";
import { MediaLightbox } from "./media-lightbox";
import { NodeMediaList, type NodeMediaListProps } from "./node-media-list";


export type GlobalWorkspaceMediaTabProps = {
  walkthroughId: string;
  globalMedia: MediaRecord[];
  /** The Nodes' own photos and videos, listed under the walk's. */
  onNodes?: NodeMediaListProps;
};

export function GlobalWorkspaceMediaTab({
  walkthroughId,
  globalMedia,
  onNodes,
}: GlobalWorkspaceMediaTabProps) {
  const isReadonly = useIsReadonly();
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [pendingMediaUploads, setPendingMediaUploads] = useState<PendingMediaUpload[]>([]);
  // What this page uploaded or deleted since load outlives the tab (KAL-696).
  const [confirmedMedia, setConfirmedMedia] = useState<MediaRecord[]>(() =>
    uploadedGlobalMedia(walkthroughId),
  );
  const [deletedMediaIds, setDeletedMediaIds] = useState<Set<string>>(() =>
    deletedGlobalMediaIds(walkthroughId),
  );
  // Files kept on this device with no connection show again, marked waiting,
  // and go up now if they can.
  useEffect(() => {
    let cancelled = false;
    const stopListening = onGlobalMediaSettled((settledWalkthroughId, settled) => {
      if (cancelled || settledWalkthroughId !== walkthroughId) return;
      if (settled.state === "uploaded") {
        setConfirmedMedia((prev) =>
          prev.some((item) => item.id === settled.record.id) ? prev : [...prev, settled.record],
        );
        setPendingMediaUploads((prev) => prev.filter((entry) => entry.localId !== settled.localId));
      } else {
        setPendingMediaUploads((prev) =>
          prev.map((entry) =>
            entry.localId === settled.localId
              ? { ...entry, status: "error", error: settled.reason }
              : entry,
          ),
        );
      }
    });
    const stopHearing = hearMediaGone((localId) =>
      setPendingMediaUploads((prev) =>
        prev.some((entry) => entry.localId === localId && entry.status === "waiting")
          ? prev.filter((entry) => entry.localId !== localId)
          : prev,
      ),
    );
    void listPendingGlobalMedia(walkthroughId).then((rows) => {
      if (cancelled) return;
      setPendingMediaUploads((prev) => {
        const known = new Set(prev.map((entry) => entry.localId));
        const waiting = rows
          .filter((media) => !known.has(media.localId))
          .map((media): PendingMediaUpload => ({
            localId: media.localId,
            fileName: media.file.name,
            kind: media.kind,
            status: "waiting",
            file: media.file,
          }));
        return waiting.length > 0 ? [...prev, ...waiting] : prev;
      });
      if (rows.length > 0) void flushPendingGlobalMedia(walkthroughId);
    });
    return () => {
      cancelled = true;
      stopListening();
      stopHearing();
    };
  }, [walkthroughId]);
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

  const nodesHaveMedia = onNodes?.nodes.some((node) => onNodes.nodeMedia[node.id]?.length) ?? false;

  function setMediaPending(localId: string, patch: Partial<PendingMediaUpload>) {
    setPendingMediaUploads((prev) =>
      prev.map((entry) => (entry.localId === localId ? { ...entry, ...patch } : entry)),
    );
  }

  function uploadMediaFile(localId: string, file: File, kind: "photo" | "video") {
    void (async () => {
      const outcome = await uploadOrKeepGlobalMedia({ walkthroughId, localId, file, kind });
      if (outcome.state === "waiting") {
        setMediaPending(localId, { status: "waiting", error: undefined });
        return;
      }
      if (outcome.state === "refused") {
        setMediaPending(localId, { status: "error", error: outcome.reason });
        return;
      }
      rememberUploadedGlobalMedia(walkthroughId, outcome.record);
      setConfirmedMedia((prev) => [...prev, outcome.record]);
      setPendingMediaUploads((prev) =>
        prev.filter((entry) => entry.localId !== localId),
      );
    })();
  }

  function onMediaFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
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
    if (!entry?.file || entry.kind === "audio") return;
    setMediaPending(localId, { status: "uploading", error: undefined });
    uploadMediaFile(localId, entry.file, entry.kind);
  }

  const mediaDrop = useMediaDrop({
    inputRef: mediaInputRef,
    enabled: !isReadonly,
    label: "Drop to add to this walk",
  });

  return (
    <>
      <div {...mediaDrop.dropProps} className="relative flex min-h-full flex-col gap-3 p-3">
        {isReadonly ? null : (
          <>
            <button
              type="button"
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 text-[13px] pointer-coarse:min-h-11 font-medium text-[var(--text-primary)]"
              onClick={() => mediaInputRef.current?.click()}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add photos or video
            </button>
            <MediaFileInput inputRef={mediaInputRef} onChange={onMediaFilesSelected} />
          </>
        )}

        {visibleGlobalMedia.length > 0 || pendingMediaUploads.length > 0 ? (
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
            {/* The panel says Media. A name helps only beside "On Nodes". */}
            {nodesHaveMedia ? (
              <h3 className="mb-3 text-[12px] font-semibold text-[var(--text-muted)]">Whole walkthrough</h3>
            ) : null}
            <MediaCarousel
              items={visibleGlobalMedia}
              thumbSize="full"
              pendingUploads={pendingMediaUploads}
              onItemClick={(index) => setMediaLightboxIndex(index)}
              onDeleted={(mediaId) => {
                rememberGlobalMediaVisibility(walkthroughId, mediaId, true);
                setDeletedMediaIds((prev) => {
                  const next = new Set(prev);
                  next.add(mediaId);
                  return next;
                });
              }}
              onRetryUpload={retryMediaUpload}
              onDismissUpload={(localId) => {
                // Remove on a waiting file also takes it off this device.
                void dropPendingMedia(localId);
                setPendingMediaUploads((prev) =>
                  prev.filter((entry) => entry.localId !== localId),
                );
              }}
            />
          </section>
        ) : nodesHaveMedia ? null : (
          <PanelEmptyLine>No photos or videos for the whole walkthrough yet.</PanelEmptyLine>
        )}
        {onNodes ? <NodeMediaList {...onNodes} /> : null}
        {mediaDrop.veil}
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
