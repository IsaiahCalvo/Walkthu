// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload } from "./pin-state";

const deleteMediaAction = vi.fn();
vi.mock("@/app/actions/media-actions", () => ({
  deleteMediaAction: (...args: unknown[]) => deleteMediaAction(...args),
}));
vi.mock("./use-media-history", () => ({
  useRecordMediaDelete: () => vi.fn(),
}));
vi.mock("../viewer-mode", () => ({
  useIsReadonly: () => false,
}));

import { MediaCarousel } from "./media-carousel";

const savedPhoto: MediaRecord = {
  id: "media-new",
  kind: "photo",
  node_id: "node-1",
  captured_at_ms: 1,
  storage_path: "walk/node-1/new.jpg",
  signedUrl: "/signed/new.jpg",
};

const olderPhoto: MediaRecord = {
  ...savedPhoto,
  id: "media-old",
  storage_path: "walk/node-1/old.jpg",
  signedUrl: "/signed/old.jpg",
};

const finishedUpload: PendingMediaUpload = {
  localId: "local-1",
  fileName: "new.jpg",
  kind: "photo",
  status: "uploaded",
  mediaId: "media-new",
  file: new File(["x"], "new.jpg", { type: "image/jpeg" }),
};

describe("a finished upload in the Node's Media tab (#586)", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:new"),
      revokeObjectURL: vi.fn(),
    }));
    deleteMediaAction.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens the saved photo from the preview", async () => {
    const onItemClick = vi.fn();
    render(
      <MediaCarousel
        items={[olderPhoto, savedPhoto]}
        thumbSize="compact"
        pendingUploads={[finishedUpload]}
        onItemClick={onItemClick}
      />,
    );
    await waitFor(() => expect(screen.getByText("2 / 2")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Open photo" }));
    expect(onItemClick).toHaveBeenCalledWith(1);
  });

  it("removes the saved photo from the preview after the user confirms", async () => {
    const onDeleted = vi.fn();
    const onDismissUpload = vi.fn();
    render(
      <MediaCarousel
        items={[olderPhoto, savedPhoto]}
        thumbSize="compact"
        pendingUploads={[finishedUpload]}
        onDeleted={onDeleted}
        onDismissUpload={onDismissUpload}
      />,
    );
    await waitFor(() => expect(screen.getByText("2 / 2")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Remove item" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("media-new"));
    expect(onDismissUpload).toHaveBeenCalledWith("local-1");
    await waitFor(() =>
      expect(deleteMediaAction).toHaveBeenCalledWith({ mediaAssetId: "media-new" }),
    );
  });

  it("offers no Open or Remove while the file is still uploading", async () => {
    render(
      <MediaCarousel
        items={[olderPhoto]}
        thumbSize="compact"
        pendingUploads={[{ ...finishedUpload, status: "uploading", mediaId: undefined }]}
        onItemClick={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText("2 / 2")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Open photo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove item" })).toBeNull();
  });
});
