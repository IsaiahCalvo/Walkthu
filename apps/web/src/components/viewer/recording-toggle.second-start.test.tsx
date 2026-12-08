// @vitest-environment jsdom

// #597: a second Start on the same walk joined the open take with its own
// mic, and whichever upload landed first won. Now the second screen shows
// the take as recording elsewhere, and a second tab on the device is
// refused before it opens the mic.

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

function Harness({ initialActive }: { initialActive: string | null }) {
  const [active, setActive] = useState<string | null>(initialActive);
  const [pausedAt, setPausedAt] = useState<string | null>(null);
  return (
    <RecordingToggle
      walkthroughId={WALKTHROUGH}
      activeRecordingId={active}
      activeRecordingPausedAt={pausedAt}
      onActiveRecordingChange={setActive}
      onActiveRecordingPausedChange={(paused) => setPausedAt(paused ? new Date().toISOString() : null)}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: mocks.trackStop }] })) },
  });
  mocks.startAction.mockResolvedValue({ ok: true, recordingId: RECORDING });
  mocks.endAction.mockResolvedValue({ ok: true, durationMs: 1000 });
  mocks.finish.mockResolvedValue({ ok: true, blob: new Blob(["abc"]), mimeType: "audio/webm" });
  mocks.upload.mockResolvedValue({ ok: true, storagePath: "a/b.webm" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a second Start on the same walk (#597)", () => {
  it("shows a take the server says was already open as recording elsewhere", async () => {
    mocks.startAction.mockResolvedValue({
      ok: true,
      recordingId: RECORDING,
      existingStartedAt: "2026-12-02T10:00:00.000Z",
    });
    render(<Harness initialActive={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await act(async () => {});

    expect(screen.getByTestId("recording-elsewhere")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop Walkthrough" })).toBeNull();
    expect(screen.getAllByText("This walk is already recording on another screen.").length).toBeGreaterThan(0);
    // The mic opened for the try is let go at once.
    expect(mocks.trackStop).toHaveBeenCalled();
  });

  it("refuses before the mic opens while another tab on this device records the walk", async () => {
    const request = vi.fn(async (_name: string, _options: unknown, callback: (lock: null) => unknown) => callback(null));
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
    try {
      render(<Harness initialActive={null} />);
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      await act(async () => {});

      expect(request).toHaveBeenCalledWith(
        `walkthru-recording:${WALKTHROUGH}`,
        { ifAvailable: true },
        expect.any(Function),
      );
      expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
      expect(mocks.startAction).not.toHaveBeenCalled();
      expect(screen.getAllByText("This walk is already recording in another tab. Stop it there first.").length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    } finally {
      delete (navigator as { locks?: unknown }).locks;
    }
  });
});
