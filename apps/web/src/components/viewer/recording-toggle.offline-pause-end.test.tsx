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

import { PENDING_RECORDING_UPLOADED_EVENT } from "@/lib/pending-recording-events";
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

// Codex on PR 603: a pause made offline on a take started online, then a
// Stop offline, ended up stored as recorded time, because the outbox ended
// the take before the retried Pause reached the server (#571). And after the
// kept take uploaded, "saved on this device" stayed up (#598).
describe("a take paused and stopped with no connection", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the device's paused total for the end and drops the late pause", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    await startRecording();
    mocks.pauseAction.mockImplementation(offline);
    mocks.resumeAction.mockImplementation(offline);
    mocks.endAction.mockImplementation(offline);

    vi.setSystemTime(new Date("2026-12-02T10:00:01.900Z"));
    await press("Pause");
    vi.setSystemTime(new Date("2026-12-02T10:00:06.400Z"));
    await press("Resume");
    vi.setSystemTime(new Date("2026-12-02T10:00:07.400Z"));
    await press("Stop Walkthrough");

    expect(mocks.endAction).toHaveBeenCalledWith({
      recordingId: RECORDING,
      endedAt: "2026-12-02T10:00:07.400Z",
      pausedDurationMs: 4_500,
    });
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({ recordingId: RECORDING, needsEnd: true, pausedDurationMs: 4_500 }),
    );

    // The connection comes back: the pause is not sent after the end.
    const pausesSent = mocks.pauseAction.mock.calls.length;
    mocks.pauseAction.mockResolvedValue({ ok: false, reason: "Recording has already ended." });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(mocks.pauseAction.mock.calls.length).toBe(pausesSent);
    expect(screen.queryByText("Recording has already ended.")).toBeNull();
  });

  it("clears the saved-on-this-device note once the take has uploaded", async () => {
    await startRecording();
    mocks.endAction.mockImplementation(offline);
    await press("Stop Walkthrough");
    expect(screen.getAllByText(/saved on this device/).length).toBeGreaterThan(0);

    // Another take uploading changes nothing.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PENDING_RECORDING_UPLOADED_EVENT, { detail: { recordingId: "other" } }),
      );
    });
    expect(screen.getAllByText(/saved on this device/).length).toBeGreaterThan(0);

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PENDING_RECORDING_UPLOADED_EVENT, { detail: { recordingId: RECORDING } }),
      );
    });
    await vi.waitFor(() => expect(screen.queryByText(/saved on this device/)).toBeNull());
  });
});
