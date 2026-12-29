// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WalkthroughAudioPlayer } from "./walkthrough-audio-player";

// As Firefox wrote one: a block with no "can start here" mark (KAL-1048).
const OPEN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const recording = (flags: number) => new Uint8Array([
  0x1a, 0x45, 0xdf, 0xa3, 0x81, 0x00, 0x18, 0x53, 0x80, 0x67, ...OPEN,
  0x1f, 0x43, 0xb6, 0x75, ...OPEN, 0xa3, 0x85, 0x81, 0x00, 0x00, flags, 0x55,
]);
const answer = (flags: number) => vi.fn(async () => new Response(recording(flags)));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:mended");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function jumpFails(audio: HTMLAudioElement) {
  Object.defineProperty(audio, "currentTime", { value: 1e9, writable: true, configurable: true });
  fireEvent.error(audio);
}

it("plays an older Firefox recording from a copy put right", async () => {
  vi.stubGlobal("fetch", answer(0x00));
  const unavailable = vi.fn();
  const { container } = render(<WalkthroughAudioPlayer src="https://files/a.webm" seedKey="r" onSourceUnavailable={unavailable} />);
  jumpFails(container.querySelector("audio")!);
  await waitFor(() => expect(container.querySelector("audio")!.getAttribute("src")).toBe("blob:mended"));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(unavailable).not.toHaveBeenCalled();
});

it("still says so when a sound with nothing to put right won't play", async () => {
  vi.stubGlobal("fetch", answer(0x80));
  const { container } = render(<WalkthroughAudioPlayer src="https://files/b.webm" seedKey="r" />);
  jumpFails(container.querySelector("audio")!);
  expect((await screen.findByRole("alert")).textContent).toContain("Press Play to retry");
  expect(container.querySelector("audio")!.getAttribute("src")).toBe("https://files/b.webm");
});
