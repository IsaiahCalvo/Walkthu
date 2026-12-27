// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughAudioPlayer } from "./walkthrough-audio-player";

// jsdom has no real media: give the <audio> a 60 s length and a plain clock.
function fakeMedia(container: HTMLElement) {
  const audio = container.querySelector("audio")!;
  let now = 0;
  Object.defineProperty(audio, "duration", { configurable: true, get: () => 60 });
  Object.defineProperty(audio, "currentTime", {
    configurable: true,
    get: () => now,
    set: (v: number) => {
      now = v;
    },
  });
  return { time: () => now };
}

// #567: keyboard users could not move through the audio at all.
describe("WalkthroughAudioPlayer seeking", () => {
  afterEach(() => cleanup());

  it("moves with the arrow, Home and End keys on the waveform", () => {
    const onTime = vi.fn();
    const { container } = render(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" onTimeUpdateMs={onTime} />);
    const media = fakeMedia(container);
    const slider = screen.getByRole("slider", { name: "Audio scrubber" });

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(media.time()).toBe(5);
    expect(onTime).toHaveBeenLastCalledWith(5_000);
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(media.time()).toBe(0);
    fireEvent.keyDown(slider, { key: "End" });
    expect(media.time()).toBe(60);
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.keyDown(slider, { key: "Home" });
    expect(media.time()).toBe(0);
  });

  it("moves to a time asked for from outside", () => {
    const onTime = vi.fn();
    const { container, rerender } = render(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" onTimeUpdateMs={onTime} />);
    const media = fakeMedia(container);
    rerender(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" onTimeUpdateMs={onTime} seekRequest={{ ms: 5_000 }} />);
    expect(media.time()).toBe(5);
    expect(onTime).toHaveBeenLastCalledWith(5_000);
  });

  it("stops at the end of a marked range, then plays on when Play is pressed", () => {
    const { container, rerender } = render(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" />);
    const media = fakeMedia(container);
    const audio = container.querySelector("audio")!;
    let paused = true;
    Object.defineProperty(audio, "paused", { configurable: true, get: () => paused });
    audio.play = vi.fn(async () => void (paused = false));
    audio.pause = vi.fn(() => void (paused = true));

    rerender(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" playFrom={{ ms: 4_000, untilMs: 7_000 }} />);
    expect(media.time()).toBe(4);
    expect(paused).toBe(false);
    audio.currentTime = 6.9;
    fireEvent.timeUpdate(audio);
    expect(paused).toBe(false);
    audio.currentTime = 7.1;
    fireEvent.timeUpdate(audio);
    expect(paused).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    audio.currentTime = 9;
    fireEvent.timeUpdate(audio);
    expect(paused).toBe(false);
  });

  it("closes the speed choices on a press elsewhere, and on Escape", () => {
    render(<WalkthroughAudioPlayer src="a.webm" seedKey="r1" />);
    const speed = screen.getByRole("button", { name: "Playback speed 1x" });
    const open = () => screen.queryByTestId("audio-rate-options") !== null;

    fireEvent.click(speed);
    expect(open()).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(open()).toBe(false);

    fireEvent.click(speed);
    fireEvent.keyDown(speed, { key: "Escape" });
    expect(open()).toBe(false);

    fireEvent.click(speed);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Set playback speed 2x" }));
    fireEvent.click(screen.getByRole("button", { name: "Set playback speed 2x" }));
    expect(screen.getByRole("button", { name: "Playback speed 2x" })).toBeTruthy();
  });
});
