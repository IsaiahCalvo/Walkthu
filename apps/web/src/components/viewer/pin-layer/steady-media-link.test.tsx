// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { AudioPlayer } from "./audio-carousel-players";
import { RealMediaSlide } from "./media-carousel-slides";
import { MediaLightbox } from "./media-lightbox";

const media = (id: string, kind: "photo" | "video" | "audio", link: string): MediaRecord => ({
  id, kind, node_id: "n1", captured_at_ms: 0, storage_path: `${id}.bin`, signedUrl: `https://example.test/${id}?${link}`,
});
const pause = vi.fn();
const play = vi.fn(() => Promise.resolve());

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
  HTMLMediaElement.prototype.pause = pause;
  HTMLMediaElement.prototype.play = play as unknown as HTMLMediaElement["play"];
});
afterEach(() => { cleanup(); pause.mockClear(); play.mockClear(); });

it("a new link for a photo on show does not load it again; a dead link gives way to the newest", () => {
  const slide = (link: string) => <RealMediaSlide item={media("thumb", "photo", link)} thumbClass="" safeIndex={0} />;
  const { container, rerender } = render(slide("first"));
  const src = () => container.querySelector("img")!.getAttribute("src");
  rerender(slide("second"));
  expect(src()).toBe("https://example.test/thumb?first");
  fireEvent.error(container.querySelector("img")!);
  expect(src()).toBe("https://example.test/thumb?second");
  fireEvent.error(container.querySelector("img")!);
  expect(src()).toBe("https://example.test/thumb?second");
});

it("a new link leaves a playing video alone; when the old one dies it goes on from the same second", () => {
  const box = (link: string) => <MediaLightbox open items={[media("clip", "video", link)]} initialIndex={0} onClose={vi.fn()} />;
  const { rerender } = render(box("first"));
  const video = () => screen.getByTestId("lightbox-video") as HTMLVideoElement;
  fireEvent.playing(video());
  video().currentTime = 42;
  pause.mockClear();
  rerender(box("second"));
  expect(video().getAttribute("src")).toBe("https://example.test/clip?first");
  expect(pause).not.toHaveBeenCalled();
  fireEvent.error(video());
  expect(video().getAttribute("src")).toBe("https://example.test/clip?second");
  expect(video().currentTime).toBe(42);
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.error(video());
  expect(screen.getByRole("alert").textContent).toContain("play this video");
});

it("a new link leaves a playing recording alone; when the old one dies the newest takes over at the same second", () => {
  const player = (link: string) => <AudioPlayer item={media("voice", "audio", link)} />;
  const { container, rerender } = render(player("first"));
  const audio = () => container.querySelector("audio")!;
  Object.defineProperty(audio(), "duration", { configurable: true, value: 100 });
  fireEvent.loadedMetadata(audio());
  fireEvent.keyDown(screen.getByTestId("audio-waveform"), { key: "ArrowRight" });
  const at = audio().currentTime;
  expect(at).toBeGreaterThan(0);
  pause.mockClear();
  rerender(player("second"));
  expect(audio().getAttribute("src")).toBe("https://example.test/voice?first");
  expect(pause).not.toHaveBeenCalled();
  fireEvent.error(audio());
  expect(audio().getAttribute("src")).toBe("https://example.test/voice?second");
  expect(audio().currentTime).toBe(at);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a photo no link opens shows an icon, and is tried again when the connection is back", () => {
  const { container } = render(<RealMediaSlide item={media("gone", "photo", "only")} thumbClass="" safeIndex={0} />);
  const img = () => container.querySelector("img")!;
  expect(screen.queryByLabelText("Photo unavailable")).toBeNull();
  fireEvent.error(img());
  expect(screen.getByLabelText("Photo unavailable")).toBeTruthy();
  expect(img().style.display).toBe("none");
  fireEvent(window, new Event("online"));
  expect(screen.queryByLabelText("Photo unavailable")).toBeNull();
  expect(img().style.display).toBe("");
});
