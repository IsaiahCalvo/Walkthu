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

  it("shows the saved copy of a photo this browser can't read, such as a HEIC", async () => {
    const { container } = render(
      <MediaCarousel
        items={[savedPhoto]}
        thumbSize="compact"
        pendingUploads={[{ ...finishedUpload, fileName: "new.heic" }]}
      />,
    );
    await waitFor(() => expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:new"));
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/signed/new.jpg");
  });

  it.each([
    ["the server can't be reached", () => deleteMediaAction.mockRejectedValueOnce(new Error("network error"))],
    ["the server says no", () => deleteMediaAction.mockResolvedValueOnce({ ok: false, reason: "no" })],
  ])("brings the photo back and says so when %s", async (_name, arrange) => {
    arrange();
    const onDeleted = vi.fn();
    render(<MediaCarousel items={[olderPhoto, savedPhoto]} thumbSize="compact" onDeleted={onDeleted} />);
    expect(screen.getByText("2 / 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove item" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t delete the photo.");
    expect(screen.getByText("2 / 2")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it.each([
    ["node-1", "It is removed from this Node for everyone."],
    [null, "It is removed from this walkthrough for everyone."],
  ])("names where the photo is removed from (node %s)", async (nodeId, words) => {
    render(<MediaCarousel items={[{ ...savedPhoto, node_id: nodeId }]} thumbSize="compact" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove item" }));
    expect(await screen.findByText(words)).toBeTruthy();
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
