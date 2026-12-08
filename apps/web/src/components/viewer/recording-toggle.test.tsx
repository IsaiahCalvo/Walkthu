// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Multi-device recording is on by default now. This file pins the one-device
// path, so it turns that flag off.
beforeEach(() => window.localStorage.setItem("walkthrough.flag.multi-device-recording", "0"));
afterEach(() => window.localStorage.removeItem("walkthrough.flag.multi-device-recording"));

const mocks = vi.hoisted(() => ({
  startAction: vi.fn(),
  endAction: vi.fn(),
  keepPendingRecording: vi.fn(),
  sendRecordingStoppedNote: vi.fn(),
  abort: vi.fn(),
  snapshot: vi.fn(),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: mocks.startAction,
  endWalkthroughRecordingAction: mocks.endAction,
  pauseWalkthroughRecordingAction: vi.fn(),
  resumeWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: mocks.sendRecordingStoppedNote,
  startWalkthroughRecorder: () => ({
    pause: vi.fn(),
    resume: vi.fn(),
    finish: vi.fn(),
    stopAndUpload: vi.fn(),
    abort: mocks.abort,
    snapshot: mocks.snapshot,
  }),
  uploadWalkthroughRecording: vi.fn(),
}));
vi.mock("@/lib/pending-recordings", () => ({
  flushPendingRecordings: vi.fn(async () => []),
  keepPendingRecording: mocks.keepPendingRecording,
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

function Harness() {
  return (
    <RecordingToggle
      walkthroughId={WALKTHROUGH}
      activeRecordingId={null}
      activeRecordingPausedAt={null}
      onActiveRecordingChange={vi.fn()}
      onActiveRecordingPausedChange={vi.fn()}
    />
  );
}

async function startRecording() {
  const view = render(<Harness />);
  const start = screen.getAllByRole("button")[0]!;
  await act(async () => {
    fireEvent.click(start);
  });
  return view;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
  });
  mocks.startAction.mockResolvedValue({ ok: true, recordingId: RECORDING });
  mocks.keepPendingRecording.mockResolvedValue(true);
  mocks.snapshot.mockReturnValue({ blob: new Blob(["abc"]), mimeType: "audio/webm" });
});

describe("closing the tab mid-recording (KAL-820)", () => {
  it("sends a stopped note and keeps the audio so far on the device", async () => {
    await startRecording();
    expect(mocks.startAction).toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(mocks.sendRecordingStoppedNote).toHaveBeenCalledWith(WALKTHROUGH, RECORDING);
    expect(mocks.keepPendingRecording).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: RECORDING,
        walkthroughId: WALKTHROUGH,
        mimeType: "audio/webm",
        needsEnd: true,
      }),
    );
    expect(mocks.abort).toHaveBeenCalledTimes(1);

    // A second leave event (the viewer unmounting after) does nothing more.
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(mocks.sendRecordingStoppedNote).toHaveBeenCalledTimes(1);
  });

  it("does the same when the viewer closes mid-recording", async () => {
    const view = await startRecording();
    view.unmount();
    expect(mocks.sendRecordingStoppedNote).toHaveBeenCalledWith(WALKTHROUGH, RECORDING);
    expect(mocks.keepPendingRecording).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when no recording is going", () => {
    render(<Harness />);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(mocks.sendRecordingStoppedNote).not.toHaveBeenCalled();
    expect(mocks.keepPendingRecording).not.toHaveBeenCalled();
  });
});
