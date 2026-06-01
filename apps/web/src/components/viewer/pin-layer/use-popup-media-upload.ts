"use client";

import { useRef, type ChangeEvent, type Dispatch } from "react";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { MediaRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload, PinLayerAction } from "./pin-state";

export const MAX_MEDIA_FILES = 10; // UI-SPEC default: max-files-at-once 10

type PopupMediaKind = "photo" | "video";

type UsePopupMediaUploadArgs = {
  walkthroughId: string;
  nodeId: string;
  dispatch: Dispatch<PinLayerAction>;
  pendingMediaUploads: ReadonlyArray<PendingMediaUpload>;
};

export function usePopupMediaUpload({
  walkthroughId,
  nodeId,
  dispatch,
  pendingMediaUploads,
}: UsePopupMediaUploadArgs) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  function startUpload(localId: string, file: File, kind: PopupMediaKind) {
    void (async () => {
      const result = await uploadPinMedia({ nodeId, file });
      if (!result.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: nodeId, localId, error: result.reason });
        dispatchWalkthroughEvent("walkthrough.media.failed", {
          walkthroughId,
          nodeId,
          localId,
          kind,
          counted: true,
        });
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.mediaAssetId,
      });
      if (!urlRes.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: nodeId, localId, error: urlRes.reason });
        dispatchWalkthroughEvent("walkthrough.media.failed", {
          walkthroughId,
          nodeId,
          localId,
          kind,
          counted: true,
        });
        return;
      }
      const record: MediaRecord = {
        id: result.mediaAssetId,
        kind,
        node_id: nodeId,
        captured_at_ms: Date.now(),
        storage_path: "",
        created_during_recording_id: result.createdDuringRecordingId,
        createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
        signedUrl: urlRes.signedReadUrl,
      };
      dispatch({ type: "MEDIA_UPLOAD_CONFIRMED", pinId: nodeId, localId, record });
      dispatchWalkthroughEvent("walkthrough.media.confirmed", {
        walkthroughId,
        nodeId,
        mediaId: record.id,
        kind,
        counted: true,
      });
    })();
  }

  function onFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    e.target.value = "";
    for (const file of files) {
      const localId = `optimistic-${nodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isVideo = file.type.startsWith("video/");
      const kind: PopupMediaKind = isVideo ? "video" : "photo";

      dispatchWalkthroughEvent("walkthrough.media.started", {
        walkthroughId,
        nodeId,
        localId,
        kind,
      });
      dispatch({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: nodeId,
        upload: { localId, fileName: file.name, kind, status: "uploading", file },
      });

      startUpload(localId, file, kind);
    }
  }

  function openGlobalMediaLinkPanel() {
    dispatchWalkthroughEvent("walkthrough.global-media.open", {
      walkthroughId,
      nodeId,
    });
  }

  function onRetryMediaUpload(localId: string) {
    const pending = pendingMediaUploads.find((u) => u.localId === localId);
    if (!pending || !pending.file) {
      return;
    }
    if (pending.kind !== "photo" && pending.kind !== "video") {
      return;
    }
    dispatchWalkthroughEvent("walkthrough.media.started", {
      walkthroughId,
      nodeId,
      localId,
      kind: pending.kind,
    });
    dispatch({ type: "MEDIA_UPLOAD_RETRY", pinId: nodeId, localId });
    startUpload(localId, pending.file, pending.kind);
  }

  function onDismissMediaUpload(localId: string) {
    dispatch({ type: "MEDIA_UPLOAD_DISMISSED", pinId: nodeId, localId });
  }

  return {
    fileInputRef,
    onFilesSelected,
    openGlobalMediaLinkPanel,
    onRetryMediaUpload,
    onDismissMediaUpload,
  };
}
