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
  keep: vi.fn(),
  retry: vi.fn(),
  hold: vi.fn(),
  release: vi.fn(),
  drop: vi.fn(),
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
  keepPendingRecording: mocks.keep,
  PENDING_RECORDINGS_RETRY_EVENT: "retry",
  pendingRecordingFileName: vi.fn(),
  requestPendingRecordingsRetry: mocks.retry,
  saveRecordingToDevice: vi.fn(),
}));
vi.mock("@/lib/pending-recordings-store", () => ({
  holdPendingRecording: mocks.hold,
  dropPendingRecordingCopy: mocks.drop,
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
  mocks.keep.mockResolvedValue(true);
  mocks.hold.mockReturnValue(mocks.release);
  mocks.drop.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function startThenStop() {
  render(<Harness />);
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button")[0]!);
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Stop Walkthrough" }));
  });
}

// #623: Stop kept the take on the device only after the server failed, so a
// reload while it showed "Saving" lost the whole recording.
describe("a take is safe on the device while Stop saves it", () => {
  it("leaves the outbox once the take has uploaded", async () => {
    mocks.endAction.mockResolvedValue({ ok: true, durationMs: 2_000 });
    await startThenStop();
    await vi.waitFor(() => expect(mocks.release).toHaveBeenCalled());

    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.drop).toHaveBeenCalledWith(RECORDING, undefined, { ifByteLength: 3 });
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.retry).not.toHaveBeenCalled();
  });

  it("stays in the outbox when the upload fails, and lets the outbox try it", async () => {
    mocks.endAction.mockResolvedValue({ ok: true, durationMs: 2_000 });
    mocks.upload.mockResolvedValue({ ok: false, reason: "Upload timed out.", retryable: true });
    await startThenStop();
    await vi.waitFor(() => expect(mocks.retry).toHaveBeenCalled());

    expect(mocks.drop).not.toHaveBeenCalled();
    expect(mocks.keep).toHaveBeenLastCalledWith(
      expect.objectContaining({ recordingId: RECORDING, needsEnd: false, durationMs: 2_000 }),
    );
    expect(mocks.release).toHaveBeenCalledTimes(1);
    // The hold goes before the retry, or the outbox would skip the take.
    expect(mocks.release.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.retry.mock.invocationCallOrder[0]!,
    );
  });
  // Last: the save it starts never finishes.
  it("goes in the outbox before the server answers, held back from this tab's outbox", async () => {
    mocks.endAction.mockReturnValue(new Promise(() => {}));
    await startThenStop();

    expect(mocks.hold).toHaveBeenCalledWith(RECORDING);
    expect(mocks.keep).toHaveBeenCalledTimes(1);
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: RECORDING,
        walkthroughId: WALKTHROUGH,
        mimeType: "audio/webm",
        needsEnd: true,
        create: null,
      }),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.release).not.toHaveBeenCalled();
  });
});
