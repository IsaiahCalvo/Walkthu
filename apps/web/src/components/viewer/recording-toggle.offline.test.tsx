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
  pauseAction: vi.fn(),
  resumeAction: vi.fn(),
  startRecorder: vi.fn(),
  recorderPause: vi.fn(),
  recorderResume: vi.fn(),
  finish: vi.fn(),
  keep: vi.fn(),
  retry: vi.fn(),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: mocks.startAction,
  endWalkthroughRecordingAction: mocks.endAction,
  pauseWalkthroughRecordingAction: mocks.pauseAction,
  resumeWalkthroughRecordingAction: mocks.resumeAction,
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: (args: { recordingId: string }) => {
    mocks.startRecorder(args);
    return {
      pause: mocks.recorderPause,
      resume: mocks.recorderResume,
      finish: mocks.finish,
      stopAndUpload: vi.fn(),
      abort: vi.fn(),
      snapshot: vi.fn(() => null),
    };
  },
  uploadWalkthroughRecording: vi.fn(),
}));
vi.mock("@/lib/pending-recordings", () => ({
  flushPendingRecordings: vi.fn(async () => []),
  keepPendingRecording: mocks.keep,
  PENDING_RECORDINGS_RETRY_EVENT: "retry",
  pendingRecordingFileName: vi.fn(),
  requestPendingRecordingsRetry: mocks.retry,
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

function Harness() {
  const [active, setActive] = useState<string | null>(null);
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

async function press(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

async function startRecording() {
  render(<Harness />);
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button")[0]!);
  });
}

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
  });
  mocks.startAction.mockResolvedValue({ ok: true, recordingId: RECORDING });
  mocks.finish.mockResolvedValue({ ok: true, blob: new Blob(["abc"]), mimeType: "audio/webm" });
  mocks.keep.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// #571: with no connection, Start recorded nothing, a failed Pause kept
// recording and a failed Resume stayed paused.
describe("recording with no connection", () => {
  it("starts on the device, and keeps the take to upload with its row later", async () => {
    mocks.startAction.mockImplementation(offline);
    await startRecording();
    const id = (mocks.startRecorder.mock.calls[0]![0] as { recordingId: string }).recordingId;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.getAllByText(/No connection\. Recording on this device/).length).toBeGreaterThan(0);

    // Pause with no row yet: the device pauses, the server isn't asked.
    await press("Pause");
    expect(mocks.recorderPause).toHaveBeenCalledTimes(1);
    expect(mocks.pauseAction).not.toHaveBeenCalled();

    await press("Stop Walkthrough");
    expect(mocks.endAction).not.toHaveBeenCalled();
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: id,
        walkthroughId: WALKTHROUGH,
        needsEnd: false,
        create: { pausedDurationMs: expect.any(Number) },
      }),
    );
    expect(mocks.retry).toHaveBeenCalled();
  });

  it("pauses and resumes the mic at the press, and tells the server when it's back", async () => {
    await startRecording();
    mocks.pauseAction.mockImplementation(offline);
    await press("Pause");
    expect(mocks.recorderPause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    expect(screen.getAllByText(/Paused on this device/).length).toBeGreaterThan(0);

    mocks.resumeAction.mockImplementation(offline);
    await press("Resume");
    expect(mocks.recorderResume).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();

    // Back online: the missed pause, then the resume, each with its press time.
    mocks.pauseAction.mockResolvedValue({ ok: true });
    mocks.resumeAction.mockResolvedValue({ ok: true, pausedDurationMs: 1 });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    const pauseAt = (mocks.pauseAction.mock.calls.at(-1)![0] as { at: string }).at;
    const resumeAt = (mocks.resumeAction.mock.calls.at(-1)![0] as { at: string }).at;
    expect(mocks.pauseAction).toHaveBeenLastCalledWith({ recordingId: RECORDING, at: expect.any(String) });
    expect(Date.parse(pauseAt)).toBeLessThanOrEqual(Date.parse(resumeAt));
    expect(mocks.resumeAction.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(
      mocks.pauseAction.mock.invocationCallOrder.at(-1)!,
    );
  });
});
