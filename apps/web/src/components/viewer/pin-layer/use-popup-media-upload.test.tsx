// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { uploadPinMedia } from "@/lib/pin-media";
import type { PendingMediaUpload, PinLayerAction } from "./pin-state";
import { usePopupMediaUpload } from "./use-popup-media-upload";

vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));

vi.mock("@/lib/pin-media", () => ({
  uploadPinMedia: vi.fn(),
}));

const uploadPinMediaMock = vi.mocked(uploadPinMedia);
const getSignedReadUrlMock = vi.mocked(getSignedReadUrlForMediaAssetAction);

function UploadHarness({
  dispatch,
  pendingMediaUploads = [],
}: {
  dispatch: (action: PinLayerAction) => void;
  pendingMediaUploads?: PendingMediaUpload[];
}) {
  const {
    fileInputRef,
    onFilesSelected,
    openGlobalMediaLinkPanel,
    onRetryMediaUpload,
    onDismissMediaUpload,
  } = usePopupMediaUpload({
    walkthroughId: "walkthrough-1",
    nodeId: "node-1",
    dispatch,
    pendingMediaUploads,
  });

  return (
    <div>
      <input
        ref={fileInputRef}
        data-testid="media-input"
        type="file"
        onChange={onFilesSelected}
      />
      <button type="button" onClick={openGlobalMediaLinkPanel}>
        Global
      </button>
      <button type="button" onClick={() => onRetryMediaUpload("local-1")}>
        Try again
      </button>
      <button type="button" onClick={() => onDismissMediaUpload("local-1")}>
        Dismiss
      </button>
    </div>
  );
}

describe("usePopupMediaUpload", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("starts, uploads, signs, and confirms selected media files", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const events: CustomEvent[] = [];
    const removeStarted = addWalkthroughEventListener(
      "walkthrough.media.started",
      (event) => events.push(event),
    );
    const removeConfirmed = addWalkthroughEventListener(
      "walkthrough.media.confirmed",
      (event) => events.push(event),
    );
    const file = new File(["image"], "photo.png", { type: "image/png" });
    uploadPinMediaMock.mockResolvedValue({
      ok: true,
      mediaAssetId: "media-1",
      createdDuringRecordingId: "recording-1",
      createdDuringRecordingStartedAt: "2026-05-29T00:00:00.000Z",
    });
    getSignedReadUrlMock.mockResolvedValue({
      ok: true,
      signedReadUrl: "https://example.com/photo.png",
    });

    render(<UploadHarness dispatch={dispatch} />);
    fireEvent.change(screen.getByTestId("media-input"), {
      target: { files: [file] },
    });

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: "node-1",
        upload: expect.objectContaining({
          fileName: "photo.png",
          kind: "photo",
          status: "uploading",
        }),
      }),
    );
    await waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "MEDIA_UPLOAD_CONFIRMED",
          pinId: "node-1",
          localId: expect.any(String),
          record: expect.objectContaining({
            id: "media-1",
            node_id: "node-1",
            signedUrl: "https://example.com/photo.png",
          }),
        }),
      );
    });
    expect(uploadPinMediaMock).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "node-1", file }));
    expect(getSignedReadUrlMock).toHaveBeenCalledWith({
      mediaAssetId: "media-1",
    });
    expect(events.map((event) => event.type)).toEqual([
      "walkthrough.media.started",
      "walkthrough.media.confirmed",
    ]);
    removeStarted();
    removeConfirmed();
  });

  it("marks uploads failed and emits a counted failure event", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const failures: CustomEvent[] = [];
    const removeFailed = addWalkthroughEventListener(
      "walkthrough.media.failed",
      (event) => failures.push(event),
    );
    const file = new File(["video"], "clip.mov", { type: "video/quicktime" });
    uploadPinMediaMock.mockResolvedValue({
      ok: false,
      reason: "too-large",
      code: "too_large",
    });

    render(<UploadHarness dispatch={dispatch} />);
    fireEvent.change(screen.getByTestId("media-input"), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "MEDIA_UPLOAD_FAILED",
          pinId: "node-1",
          error: "too-large",
        }),
      );
    });
    expect(failures[0]?.detail).toEqual(
      expect.objectContaining({
        walkthroughId: "walkthrough-1",
        nodeId: "node-1",
        kind: "video",
        counted: true,
      }),
    );
    removeFailed();
  });

  it("opens global media, retries pending uploads, and dismisses failures", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const globalEvents: CustomEvent[] = [];
    const removeGlobalMediaOpen = addWalkthroughEventListener(
      "walkthrough.global-media.open",
      (event) => globalEvents.push(event),
    );
    const file = new File(["image"], "retry.png", { type: "image/png" });
    uploadPinMediaMock.mockResolvedValue({
      ok: false,
      reason: "offline",
      code: "transport",
    });

    render(
      <UploadHarness
        dispatch={dispatch}
        pendingMediaUploads={[
          {
            localId: "local-1",
            fileName: "retry.png",
            kind: "photo",
            status: "error",
            file,
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Global" }));
    expect(globalEvents[0]?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      nodeId: "node-1",
    });

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "MEDIA_UPLOAD_RETRY",
      pinId: "node-1",
      localId: "local-1",
    });
    await waitFor(() => {
      expect(uploadPinMediaMock).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "node-1", file }));
    });

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "MEDIA_UPLOAD_DISMISSED",
      pinId: "node-1",
      localId: "local-1",
    });
    removeGlobalMediaOpen();
  });
});
