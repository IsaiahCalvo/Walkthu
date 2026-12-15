// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { AudioPlayer } from "./pin-layer/audio-carousel-players";
import { MediaLightbox } from "./pin-layer/media-lightbox";
import { WalkthroughAudioPlayer } from "./walkthrough-audio-player";

vi.mock("morphicons/react", () => ({ MorphIcon: () => null }));
const clip: MediaRecord = {
  id: "r1", kind: "audio", node_id: null, captured_at_ms: 0, storage_path: "r1", signedUrl: "blob:r1",
};
const videos: MediaRecord[] = [clip, { ...clip, id: "r2", signedUrl: "blob:r2" }].map(
  item => ({ ...item, kind: "video" }),
);
const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) { this.open = true; },
  });
});
afterEach(() => {
  cleanup();
  if (showModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  vi.restoreAllMocks();
});

it.each(["session", "node", "video"])("recovers from failed %s playback and follows actual play and pause events", async (kind) => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValue(undefined);
  const { container } = render(kind === "session" ? <WalkthroughAudioPlayer src="blob:r1" seedKey="r1" />
    : kind === "node" ? <AudioPlayer item={clip} onDelete={vi.fn()} />
      : <MediaLightbox open items={videos} initialIndex={0} onClose={vi.fn()} />);
  const media = container.querySelector("audio,video") as HTMLMediaElement;
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  expect((await screen.findByRole("alert")).textContent).toContain("retry");
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(play).toHaveBeenCalledTimes(2);
  fireEvent.playing(media);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  fireEvent.pause(media);
  expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  Object.defineProperty(media, "duration", { value: 60, configurable: true });
  const slider = screen.getByRole("slider");
  fireEvent.keyDown(slider, { key: "ArrowRight" });
  expect(media.currentTime).toBe(5);
  fireEvent.keyDown(slider, { key: "PageUp" });
  expect(media.currentTime).toBe(11);
  fireEvent.keyDown(slider, { key: "End" });
  expect(media.currentTime).toBe(60);
  expect(container.querySelector("audio,video")).toBe(media);
  if (kind === "video") {
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(container.querySelector("video")?.getAttribute("src")).toBe("blob:r2");
  }
});

it("ignores a late play rejection from a previous video", async () => {
  const first = Promise.withResolvers<void>();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockReturnValueOnce(first.promise);
  render(<MediaLightbox open items={videos} initialIndex={0} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  await act(async () => first.reject(new Error("Interrupted")));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the removal prompt on saved audio only and reports missing sources", () => {
  const { rerender } = render(<AudioPlayer item={{ ...clip, signedUrl: null }} />);
  expect(screen.getByRole("alert").textContent).toContain("Audio unavailable");
  expect(screen.queryByRole("button", { name: "Remove audio" })).toBeNull();
  const onDelete = vi.fn();
  rerender(<AudioPlayer item={clip} onDelete={onDelete} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove audio" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Remove audio" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(onDelete).toHaveBeenCalledOnce();
});
