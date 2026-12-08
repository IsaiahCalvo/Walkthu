// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Multi-device recording is on by default now. This file pins the one-device
// path, so it turns that flag off.
beforeEach(() => window.localStorage.setItem("walkthrough.flag.multi-device-recording", "0"));
afterEach(() => window.localStorage.removeItem("walkthrough.flag.multi-device-recording"));

const mocks = vi.hoisted(() => ({
  startAction: vi.fn(),
  endAction: vi.fn(),
  finish: vi.fn(),
  upload: vi.fn(),
  trackStop: vi.fn(),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: mocks.startAction,
  endWalkthroughRecordingAction: mocks.endAction,
  pauseWalkthroughRecordingAction: vi.fn(async () => ({ ok: true })),
  resumeWalkthroughRecordingAction: vi.fn(async () => ({ ok: true, pausedDurationMs: 0 })),
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: () => ({
    pause: vi.fn(),
    resume: vi.fn(),
    finish: mocks.finish,
    stopAndUpload: vi.fn(),
    abort: vi.fn(),
    snapshot: vi.fn(() => null),
  }),
  uploadWalkthroughRecording: mocks.upload,
}));
vi.mock("@/lib/pending-recordings", () => ({
  flushPendingRecordings: vi.fn(async () => []),
  keepPendingRecording: vi.fn(async () => true),
  PENDING_RECORDINGS_RETRY_EVENT: "retry",
  pendingRecordingFileName: vi.fn(),
  saveRecordingToDevice: vi.fn(),
}));

import { RecordingToggle } from "./recording-toggle";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const RECORDING = "22222222-2222-4222-8222-222222222222";

class FakeAudioContext {
  createMediaStreamSource() {
    return { connect: vi.fn() };
  }
  createAnalyser() {
    return { fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 4, getByteTimeDomainData: vi.fn() };
  }
  close() {
    return Promise.resolve();
  }
}

const changes: Array<string | null> = [];
function Harness() {
  const [active, setActive] = useState<string | null>(null);
  const [pausedAt, setPausedAt] = useState<string | null>(null);
  return (
    <RecordingToggle
      walkthroughId={WALKTHROUGH}
      activeRecordingId={active}
      activeRecordingPausedAt={pausedAt}
      onActiveRecordingChange={(id) => {
        changes.push(id);
        setActive(id);
      }}
      onActiveRecordingPausedChange={(paused) => setPausedAt(paused ? new Date().toISOString() : null)}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  changes.length = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: mocks.trackStop }] })) },
  });
  mocks.startAction.mockResolvedValue({ ok: true, recordingId: RECORDING });
  mocks.finish.mockResolvedValue({ ok: true, blob: new Blob(["abc"]), mimeType: "audio/webm" });
  mocks.upload.mockResolvedValue({ ok: true, storagePath: "a/b.webm" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// #573: Stop waited for the server before it stopped the recorder, so a slow
// connection kept recording for seconds and the take grew.
describe("Stop ends capture at the press", () => {
  it("stops the recorder and the clock before the server answers", async () => {
    let answer: (value: { ok: true; durationMs: number }) => void = () => {};
    mocks.endAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    expect(changes).toEqual([RECORDING]);

    const pressedAt = Date.now();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop Walkthrough" }));
    });
    // The server has not answered, yet capture has stopped and the button is back.
    expect(mocks.finish).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([RECORDING, null]);
    expect(screen.queryByRole("button", { name: "Stop Walkthrough" })).toBeNull();
    expect(mocks.trackStop).toHaveBeenCalled();
    const sent = mocks.endAction.mock.calls[0]![0] as { recordingId: string; endedAt: string };
    expect(sent.recordingId).toBe(RECORDING);
    expect(Math.abs(Date.parse(sent.endedAt) - pressedAt)).toBeLessThan(1_000);
    expect(mocks.upload).not.toHaveBeenCalled();

    await act(async () => {
      answer({ ok: true, durationMs: 2_300 });
    });
    expect(mocks.upload).toHaveBeenCalledTimes(1);
  });
});
