// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  abort: vi.fn(),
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
      abort: mocks.abort,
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

// #604: the recorder waited for Start's answer, so a slow connection left
// the first seconds of the walk unrecorded.
describe("Start on a slow connection", () => {
  function slowStart() {
    let answer!: (value: unknown) => void;
    mocks.startAction.mockImplementation(
      () => new Promise((resolve) => {
        answer = resolve;
      }),
    );
    return (value: unknown) => answer(value);
  }

  it("records from the press and keeps the take under the server's id", async () => {
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });

    // The server hasn't answered, and the mic is already recording.
    expect(mocks.startAction).toHaveBeenCalledTimes(1);
    expect(mocks.startRecorder).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer({ ok: true, recordingId: RECORDING });
    });
    expect(mocks.startRecorder).toHaveBeenCalledTimes(1);
    mocks.endAction.mockImplementation(offline);
    await press("Stop Walkthrough");

    expect(mocks.finish).toHaveBeenCalledTimes(1);
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({ recordingId: RECORDING, needsEnd: true }),
    );
  });

  it("drops what it recorded when the answer is that another screen has the take", async () => {
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    expect(mocks.startRecorder).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer({ ok: true, recordingId: RECORDING, existingStartedAt: "2026-12-02T10:00:00.000Z" });
    });

    expect(mocks.abort).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("recording-elsewhere")).toBeTruthy();
  });

  it("drops what it recorded when Start is refused", async () => {
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });

    await act(async () => {
      answer({ ok: false, reason: "Recording isn't allowed on this walk." });
    });

    expect(mocks.abort).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Recording isn't allowed on this walk.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
  });
});
