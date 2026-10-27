// @vitest-environment jsdom

import { createPortal } from "react-dom";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteMediaAction, getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadWalkthroughMedia, type UploadWalkthroughMediaResult } from "@/lib/pin-media";
import type { MediaRecord } from "@/lib/walkthroughs";
import { ViewerModeProvider } from "../viewer-mode";
import { GlobalWorkspaceMediaTab } from "./global-workspace-media-tab";
import type { MediaLightboxProps } from "./media-lightbox";

const mocks = vi.hoisted(() => ({
  lightboxProps: vi.fn<(props: MediaLightboxProps) => void>(),
}));

vi.mock("@/app/actions/media-actions", () => ({
  deleteMediaAction: vi.fn(),
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));

vi.mock("@/lib/pin-media", () => ({
  uploadWalkthroughMedia: vi.fn(),
}));

// A portal remains visible outside a hidden rail unless the leaf dismisses it.
vi.mock("./media-lightbox", () => ({
  MediaLightbox: (props: MediaLightboxProps) => {
    mocks.lightboxProps(props);
    return props.open ? createPortal(
      <div role="dialog" aria-label="Media viewer" data-media-id={props.items[props.initialIndex]?.id}>
        <button type="button" onClick={props.onClose}>Close media viewer</button>
      </div>,
      document.body,
    ) : null;
  },
}));

const uploadMediaMock = vi.mocked(uploadWalkthroughMedia);
const getSignedReadUrlMock = vi.mocked(getSignedReadUrlForMediaAssetAction);
const deleteMediaMock = vi.mocked(deleteMediaAction);

function mediaRecord(id: string, kind: MediaRecord["kind"] = "photo"): MediaRecord {
  return {
    id,
    kind,
    node_id: null,
    captured_at_ms: 0,
    storage_path: `${id}.media`,
    signedUrl: `https://example.com/${id}.media`,
  };
}

function MediaTabHarness({
  active,
  globalMedia,
}: {
  active: boolean;
  globalMedia: MediaRecord[];
}) {
  return (
    <div hidden={!active}>
      <GlobalWorkspaceMediaTab
        walkthroughId="walkthrough-1"
        globalMedia={globalMedia}
        active={active}
      />
    </div>
  );
}

describe("GlobalWorkspaceMediaTab activity", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("mounts the lightbox only when opened, avoiding a closed video's metadata preload", () => {
    const globalMedia = [mediaRecord("video", "video")];
    const { rerender } = render(<MediaTabHarness active globalMedia={globalMedia} />);

    expect(mocks.lightboxProps).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open video" }));
    expect(mocks.lightboxProps).toHaveBeenCalledWith(expect.objectContaining({
      open: true,
      initialIndex: 0,
      items: globalMedia,
    }));
    const openRenderCount = mocks.lightboxProps.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Close media viewer" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.lightboxProps).toHaveBeenCalledTimes(openRenderCount);
    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);
    rerender(<MediaTabHarness active globalMedia={globalMedia} />);
    expect(mocks.lightboxProps).toHaveBeenCalledTimes(openRenderCount);
  });

  it("dismisses the lightbox, pauses contained playback, and retains carousel selection when hidden", () => {
    const globalMedia = [mediaRecord("first"), mediaRecord("video", "video"), mediaRecord("last")];
    const { container, rerender } = render(<MediaTabHarness active globalMedia={globalMedia} />);
    const carousel = screen.getByTestId("media-carousel");
    fireEvent.click(screen.getByRole("button", { name: "Previous item" }));
    expect(screen.getByText("2 / 3")).toBeTruthy();
    const video = carousel.querySelector("video");
    expect(video).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open video" }));
    expect(screen.getByRole("dialog").getAttribute("data-media-id")).toBe("video");
    const openRenderCount = mocks.lightboxProps.mock.calls.length;
    const unrelatedAudio = document.createElement("audio");
    container.append(unrelatedAudio);
    const pauseMock = vi.mocked(HTMLMediaElement.prototype.pause);
    pauseMock.mockClear();

    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.lightboxProps).toHaveBeenCalledTimes(openRenderCount);
    expect(pauseMock.mock.contexts).toContain(video);
    expect(pauseMock.mock.contexts).not.toContain(unrelatedAudio);
    expect(screen.getByTestId("media-carousel")).toBe(carousel);

    rerender(<MediaTabHarness active globalMedia={globalMedia} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.lightboxProps).toHaveBeenCalledTimes(openRenderCount);
    expect(screen.getByText("2 / 3")).toBeTruthy();
    expect(carousel.querySelector("video")).toBe(video);
    fireEvent.click(screen.getByRole("button", { name: "Open video" }));
    expect(screen.getByRole("dialog").getAttribute("data-media-id")).toBe("video");
    unrelatedAudio.remove();
  });

  it("keeps an upload in progress while hidden and retains its confirmed result after reopening", async () => {
    let resolveUpload!: (result: UploadWalkthroughMediaResult) => void;
    uploadMediaMock.mockReturnValue(new Promise((resolve) => { resolveUpload = resolve; }));
    getSignedReadUrlMock.mockResolvedValue({
      ok: true,
      signedReadUrl: "https://example.com/uploaded.png",
    });
    const globalMedia: MediaRecord[] = [];
    const file = new File(["image"], "upload.png", { type: "image/png" });
    const { container, rerender } = render(<MediaTabHarness active globalMedia={globalMedia} />);
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByTestId("media-pending-slide").getAttribute("data-upload-status")).toBe("uploading");
    });
    const carousel = screen.getByTestId("media-carousel");

    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);

    expect(screen.getByTestId("media-pending-slide").getAttribute("data-upload-status")).toBe("uploading");
    expect(uploadMediaMock).toHaveBeenCalledTimes(1);
    expect(uploadMediaMock).toHaveBeenCalledWith({ walkthroughId: "walkthrough-1", file });
    await act(async () => {
      resolveUpload({
        ok: true,
        mediaAssetId: "uploaded",
        createdDuringRecordingId: null,
        createdDuringRecordingStartedAt: null,
      });
    });
    await waitFor(() => expect(screen.queryByTestId("media-pending-slide")).toBeNull());

    rerender(<MediaTabHarness active globalMedia={globalMedia} />);
    expect(screen.getByTestId("media-carousel")).toBe(carousel);
    expect(carousel.querySelector("img")?.getAttribute("src")).toBe("https://example.com/uploaded.png");
    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);
    rerender(<MediaTabHarness active globalMedia={globalMedia} />);
    expect(carousel.querySelector("img")?.getAttribute("src")).toBe("https://example.com/uploaded.png");
    expect(uploadMediaMock).toHaveBeenCalledTimes(1);
    expect(getSignedReadUrlMock).toHaveBeenCalledTimes(1);
  });

  it("retains a failed upload's original File for retry and dismissal across activity changes", async () => {
    uploadMediaMock.mockResolvedValue({ ok: false, reason: "offline", code: "transport" });
    const globalMedia: MediaRecord[] = [];
    const file = new File(["video"], "retry.mp4", { type: "video/mp4" });
    const { container, rerender } = render(<MediaTabHarness active globalMedia={globalMedia} />);
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await screen.findByRole("button", { name: "Retry" });

    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);
    rerender(<MediaTabHarness active globalMedia={globalMedia} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(uploadMediaMock).toHaveBeenCalledTimes(2);
    expect(uploadMediaMock.mock.calls[1]?.[0].file).toBe(file);
    await screen.findByRole("button", { name: "Dismiss" });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("media-pending-slide")).toBeNull();
    expect(screen.getByText("No global media yet.")).toBeTruthy();
  });

  it("retains optimistic deletion after hiding and reopening", async () => {
    deleteMediaMock.mockResolvedValue({ ok: true });
    const globalMedia = [mediaRecord("deleted")];
    const { rerender } = render(<MediaTabHarness active globalMedia={globalMedia} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove item" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(deleteMediaMock).toHaveBeenCalledWith({ mediaAssetId: "deleted" }));

    rerender(<MediaTabHarness active={false} globalMedia={globalMedia} />);
    rerender(<MediaTabHarness active globalMedia={globalMedia} />);

    expect(screen.getByText("No global media yet.")).toBeTruthy();
    expect(screen.queryByTestId("media-carousel")).toBeNull();
    expect(deleteMediaMock).toHaveBeenCalledTimes(1);
  });

  it("defaults to active and keeps readonly upload and delete controls hidden", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <GlobalWorkspaceMediaTab walkthroughId="walkthrough-1" globalMedia={[mediaRecord("shared")]} />
      </ViewerModeProvider>,
    );

    expect(screen.queryByRole("button", { name: "Add media" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove item" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open photo" }));
    expect(screen.getByRole("dialog").getAttribute("data-media-id")).toBe("shared");
    expect(uploadMediaMock).not.toHaveBeenCalled();
    expect(deleteMediaMock).not.toHaveBeenCalled();
  });
});
