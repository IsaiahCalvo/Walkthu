// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { MediaLightbox } from "./media-lightbox";

const originalDialogMethods = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal"),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close"),
};

const videoRecord: MediaRecord = {
  id: "video",
  kind: "video",
  node_id: null,
  captured_at_ms: 0,
  storage_path: "video.mp4",
  signedUrl: "https://example.com/video.mp4",
};

const photoRecord: MediaRecord = {
  id: "photo",
  kind: "photo",
  node_id: null,
  captured_at_ms: 0,
  storage_path: "photo.png",
  signedUrl: "https://example.com/photo.png",
};

describe("MediaLightbox playback cleanup", () => {
  beforeEach(() => {
    const playingMedia = new WeakSet<HTMLMediaElement>();
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: function (this: HTMLDialogElement) { this.open = true; },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: function (this: HTMLDialogElement) { this.open = false; },
    });
    vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) {
      return !playingMedia.has(this);
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      playingMedia.add(this);
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
      playingMedia.delete(this);
    });
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    for (const [name, descriptor] of Object.entries(originalDialogMethods)) {
      if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
  });

  it("pauses the captured video after a forced unmount has detached it and cleared its ref", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <MediaLightbox open items={[videoRecord]} initialIndex={0} onClose={onClose} />,
    );
    const video = screen.getByTestId("lightbox-video") as HTMLVideoElement;
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(video.paused).toBe(false);
    const pauseMock = vi.mocked(HTMLMediaElement.prototype.pause);
    pauseMock.mockClear();

    unmount();

    expect(video.isConnected).toBe(false);
    expect(pauseMock).toHaveBeenCalledTimes(1);
    expect(pauseMock.mock.contexts[0]).toBe(video);
    expect(video.paused).toBe(true);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pauses the removed video when navigating from a playing video to a photo", () => {
    render(
      <MediaLightbox open items={[videoRecord, photoRecord]} initialIndex={0} onClose={vi.fn()} />,
    );
    const video = screen.getByTestId("lightbox-video") as HTMLVideoElement;
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(video.paused).toBe(false);
    const pauseMock = vi.mocked(HTMLMediaElement.prototype.pause);
    pauseMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Next item" }));

    expect(video.isConnected).toBe(false);
    expect(screen.queryByTestId("lightbox-video")).toBeNull();
    expect(screen.getByTestId("lightbox-image").getAttribute("src")).toBe(photoRecord.signedUrl);
    expect(pauseMock).toHaveBeenCalledTimes(1);
    expect(pauseMock.mock.contexts[0]).toBe(video);
    expect(video.paused).toBe(true);
  });
});
