"use client";

import { useRef, type ChangeEvent, type Dispatch } from "react";
import { dropPendingMedia, keepPendingMedia } from "@/lib/pending-media";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { flushPendingMedia, uploadOrKeepMedia } from "./media-upload-or-keep";
import type { PendingMediaUpload, PinLayerAction } from "./pin-state";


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
    // Offline (KAL-688): the file is kept on this device and uploads later.
    void uploadOrKeepMedia({ dispatch, walkthroughId, nodeId, localId, file, kind });
  }

  function onFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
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
    if (pending.kind === "audio") {
      // Back on the device first, then up like any waiting clip.
      void keepPendingMedia({ localId, walkthroughId, nodeId, kind: "audio", file: pending.file }).then((kept) => {
        if (kept) void flushPendingMedia(walkthroughId, dispatch);
      });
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
    void dropPendingMedia(localId);
  }

  return {
    fileInputRef,
    onFilesSelected,
    openGlobalMediaLinkPanel,
    onRetryMediaUpload,
    onDismissMediaUpload,
  };
}
