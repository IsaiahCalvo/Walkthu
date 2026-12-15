// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlaybackTimeline } from "./playback-timeline";
import { WalkthroughAudioPlayer } from "./walkthrough-audio-player";
import { AudioPlayer } from "./pin-layer/audio-carousel-players";

vi.mock("@/app/actions/audio-actions", () => ({
  getSignedReadUrlForRecordingAction: async () => ({ ok: true, signedReadUrl: "blob:audio" }),
}));

const recording = {
  id: "id", duration_ms: 60000, storage_path: "recording", started_at: "", ended_at: "", paused_at: null,
  paused_duration_ms: 0,
};
const range = { id: "range", recording_id: "id", start_ms: 14000, end_ms: 16000, duration_ms: 2000, node_id: "pin" };
const players = ["timeline", "session", "node"] as const;

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function mount(kind: typeof players[number], duration = 60) {
  const dispatch = vi.fn();
  const onTime = vi.fn();
  const { container } = render(kind === "timeline"
    ? <PlaybackTimeline latestCompletedRecording={recording} activeRecording={null} audioRanges={[range]} dispatch={dispatch} />
    : kind === "node"
      ? <AudioPlayer item={{ id: "id", kind: "audio", captured_at_ms: 0, node_id: "n", storage_path: "recording", signedUrl: "blob:audio" }} />
      : <WalkthroughAudioPlayer src="blob:audio" seedKey="id" onTimeUpdateMs={onTime} />);
  await waitFor(() => expect(container.querySelector("audio")?.getAttribute("src")).toBe("blob:audio"));
  const audio = container.querySelector("audio")!;
  Object.defineProperty(audio, "duration", { configurable: true, value: duration });
  if (Number.isFinite(duration)) fireEvent.loadedMetadata(audio);
  const slider = screen.getByRole("slider");
  const capture = vi.fn();
  slider.setPointerCapture = capture;
  vi.spyOn(slider, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 200, 44));
  const send = (name: string, x: number, id = 3, button = 0) => {
    const event = new MouseEvent(name, { clientX: x, bubbles: true, button, cancelable: true });
    Object.defineProperty(event, "pointerId", { value: id });
    fireEvent(slider, event);
  };
  return { slider, audio, send, dispatch, capture, onTime };
}

it.each(players)("scrubs %s continuously, clamps at edges, and stops tracking after release", async kind => {
  const { slider, audio, capture, send, dispatch } = await mount(kind);
  send("pointerdown", 150);
  expect(audio.currentTime).toBe(15);
  expect(capture).toHaveBeenCalledWith(3);
  expect(document.activeElement).toBe(slider);
  if (kind === "timeline") expect(dispatch).toHaveBeenCalledWith({ type: "PLAYBACK_HIGHLIGHTING_NODE", nodeId: "pin" });
  send("pointermove", 20);
  expect(audio.currentTime).toBe(0);
  send("pointermove", 420);
  expect(audio.currentTime).toBe(60);
  send("pointerup", 200);
  send("pointermove", 250);
  expect(audio.currentTime).toBe(30);
  expect(slider.getAttribute("aria-valuetext")).toContain("0:30");
});

it.each(players)("cancels a %s drag without accepting stray contacts or late moves", async kind => {
  const { audio, send } = await mount(kind);
  audio.currentTime = 5;
  send("pointerdown", 220, 1, 2);
  expect(audio.currentTime).toBe(5);
  send("pointerdown", 200);
  send("pointerdown", 100, 4);
  send("pointermove", 130, 4);
  send("pointerup", 150, 4);
  expect(audio.currentTime).toBe(30);
  send("pointercancel", 300);
  send("pointermove", 120);
  send("pointerup", 200);
  expect(audio.currentTime).toBe(5);
  send("pointerdown", 250, 5);
  send("lostpointercapture", 120, 5);
  expect(audio.currentTime).toBe(5);
});

it.each(players)("uses consistent keyboard steps for %s, including endpoints", async kind => {
  const { audio, slider } = await mount(kind);
  for (const [key, time] of [["ArrowRight", 5], ["ArrowUp", 10], ["PageUp", 16], ["PageDown", 10],
    ["ArrowDown", 5], ["ArrowLeft", 0], ["End", 60], ["ArrowRight", 60], ["Home", 0]] as const) {
    expect(fireEvent.keyDown(slider, { key })).toBe(false);
    expect(audio.currentTime).toBe(time);
  }
  expect(fireEvent.keyDown(slider, { key: "Tab" })).toBe(true);
});

it.each(players)("does not seek %s before the duration is known", async kind => {
  const { audio, slider, send, capture } = await mount(kind, Infinity);
  send("pointerdown", 250);
  fireEvent.keyDown(slider, { key: "End" });
  expect(capture).not.toHaveBeenCalled();
  expect(audio.currentTime).toBe(0);
});
