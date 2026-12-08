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
  abort: vi.fn(),
  saveToDevice: vi.fn(),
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
  saveRecordingToDevice: mocks.saveToDevice,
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
  vi.useRealTimers();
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

  // Codex on PR 606: a refused Start threw away the seconds it had caught.
  it("keeps what it caught when the answer is that another screen has the take", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    expect(mocks.startRecorder).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-02T10:00:03.100Z"));

    await act(async () => {
      answer({ ok: true, recordingId: RECORDING, existingStartedAt: "2026-12-02T09:59:00.000Z" });
    });

    expect(mocks.finish).toHaveBeenCalledTimes(1);
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({
        walkthroughId: WALKTHROUGH,
        startedAt: "2026-12-02T10:00:00.000Z",
        endedAt: "2026-12-02T10:00:03.100Z",
        needsEnd: false,
        create: { pausedDurationMs: 0 },
        refusedReason: "This walk was already recording on another screen.",
      }),
    );
    expect(mocks.keep.mock.calls[0]![0].recordingId).not.toBe(RECORDING);
    expect(screen.getByTestId("recording-elsewhere")).toBeTruthy();
    expect(
      screen.getAllByText(
        "This walk is already recording on another screen. What the mic caught is kept in the Audio tab.",
      ).length,
    ).toBeGreaterThan(0);
    vi.useRealTimers();
  });

  it("keeps what it caught when Start is refused, and says where", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    vi.setSystemTime(new Date("2026-12-02T10:00:03.000Z"));

    await act(async () => {
      answer({ ok: false, reason: "Could not start recording." });
    });

    expect(mocks.abort).not.toHaveBeenCalled();
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({ refusedReason: "Could not start recording.", create: { pausedDurationMs: 0 } }),
    );
    expect(
      screen.getAllByText(
        "Could not start recording. What the mic caught is kept in the Audio tab.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    vi.useRealTimers();
  });

  it("saves to downloads when the device can't keep what it caught", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    mocks.keep.mockResolvedValue(false);
    mocks.saveToDevice.mockReturnValue(true);
    const answer = slowStart();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    vi.setSystemTime(new Date("2026-12-02T10:00:02.000Z"));

    await act(async () => {
      answer({ ok: false, reason: "Could not start recording." });
    });

    expect(mocks.saveToDevice).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByText("Could not start recording. What the mic caught was saved to your downloads.").length,
    ).toBeGreaterThan(0);
    vi.useRealTimers();
  });

  it("lets a second or less go when Start is refused at once", async () => {
    mocks.startAction.mockResolvedValue({ ok: false, reason: "Could not start recording." });
    render(<Harness />);
    await press("Start");

    expect(mocks.keep).not.toHaveBeenCalled();
    expect(screen.getAllByText("Could not start recording.").length).toBeGreaterThan(0);
  });
});

// Codex on PR 606: after a slow Start the stored length ran from the row's
// later start, 1.4 s for a 4.6 s file. Stop sends the device's span.
describe("Stop after a slow Start", () => {
  it("sends the span from the press with the end", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    let answer!: (value: unknown) => void;
    mocks.startAction.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    mocks.endAction.mockResolvedValue({ ok: false, reason: "stop here" });
    render(<Harness />);
    await press("Start");
    vi.setSystemTime(new Date("2026-12-02T10:00:03.200Z"));
    await act(async () => {
      answer({ ok: true, recordingId: RECORDING });
    });
    vi.setSystemTime(new Date("2026-12-02T10:00:04.620Z"));

    await press("Stop Walkthrough");

    expect(mocks.endAction).toHaveBeenCalledWith({
      recordingId: RECORDING,
      endedAt: "2026-12-02T10:00:04.620Z",
      spanMs: 4_620,
    });
    // Kept for the outbox with the same span, as the end didn't land.
    expect(mocks.keep).toHaveBeenCalledWith(expect.objectContaining({ needsEnd: true, spanMs: 4_620 }));
    vi.useRealTimers();
  });

  it("sends no span when Start answered quickly", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00.000Z"));
    mocks.endAction.mockResolvedValue({ ok: false, reason: "stop here" });
    render(<Harness />);
    await press("Start");
    vi.setSystemTime(new Date("2026-12-02T10:00:04.000Z"));

    await press("Stop Walkthrough");

    expect(mocks.endAction).toHaveBeenCalledWith({ recordingId: RECORDING, endedAt: "2026-12-02T10:00:04.000Z" });
    vi.useRealTimers();
  });
});
