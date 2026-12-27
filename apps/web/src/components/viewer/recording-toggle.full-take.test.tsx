// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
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
  chunk: { current: null as null | ((chunk: Blob, seq: number) => void) },
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: mocks.startAction,
  endWalkthroughRecordingAction: mocks.endAction,
  pauseWalkthroughRecordingAction: vi.fn(async () => ({ ok: true })),
  resumeWalkthroughRecordingAction: vi.fn(async () => ({ ok: true, pausedDurationMs: 0 })),
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: (args: { onChunk: (chunk: Blob, seq: number) => void }) => {
    mocks.chunk.current = args.onChunk;
    return {
    pause: vi.fn(),
    resume: vi.fn(),
    finish: mocks.finish,
    stopAndUpload: vi.fn(),
    abort: vi.fn(),
    snapshot: vi.fn(() => null),
    };
  },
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

const sized = (size: number) => ({ size }) as Blob;
const MINUTE = (60 * 64_000) / 8;

// KAL-980: one stored file holds 50 MB. A longer take used to record on and
// then be refused at the upload.
describe("a take that fills one file", () => {
  it("warns first, then saves it and starts the next one by itself", async () => {
    const NEXT = "33333333-3333-4333-8333-333333333333";
    mocks.startAction
      .mockResolvedValueOnce({ ok: true, recordingId: RECORDING })
      .mockResolvedValueOnce({ ok: true, recordingId: NEXT });
    mocks.endAction.mockResolvedValue({ ok: true, durationMs: 9_000_000 });
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
    const send = mocks.chunk.current!;

    await act(async () => send(sized(MAX_UPLOAD_BYTES - 30 * MINUTE), 0));
    expect(screen.queryByText(/almost as long as one file can hold/)).toBeNull();
    await act(async () => send(sized(22 * MINUTE), 1));
    expect(screen.getAllByText(/almost as long as one file can hold/).length).toBeGreaterThan(0);
    expect(mocks.finish).not.toHaveBeenCalled();

    await act(async () => send(sized(7 * MINUTE), 2));
    await act(async () => {});
    expect(mocks.finish).toHaveBeenCalledTimes(1);
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([RECORDING, null, NEXT]);
    expect(screen.getAllByText(/saved and a new one started/).length).toBeGreaterThan(0);

    // A late chunk from the full take must not end the new one.
    await act(async () => send(sized(MINUTE), 3));
    expect(mocks.finish).toHaveBeenCalledTimes(1);
  });
});

// A headset that ran flat used to leave the clock running over silence.
describe("a microphone that goes away", () => {
  type Track = { stop: () => void; onended?: () => void };
  const tracks: Track[] = [];
  beforeEach(() => {
    tracks.length = 0;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(async () => {
      const track: Track = { stop: mocks.trackStop };
      tracks.push(track);
      return { getTracks: () => [track] } as unknown as MediaStream;
    });
    mocks.endAction.mockResolvedValue({ ok: true, durationMs: 4_000 });
  });
  const start = async () => {
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button")[0]!);
    });
  };

  it("saves the take and goes on with the mic that is left", async () => {
    const NEXT = "33333333-3333-4333-8333-333333333333";
    mocks.startAction
      .mockResolvedValueOnce({ ok: true, recordingId: RECORDING })
      .mockResolvedValueOnce({ ok: true, recordingId: NEXT });
    await start();
    await act(async () => tracks[0]!.onended?.());
    await act(async () => {});
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([RECORDING, null, NEXT]);
    expect(screen.getAllByText(/The microphone stopped, so that recording was saved/).length).toBeGreaterThan(0);
  });

  it("saves the take and says so when there is no other mic", async () => {
    await start();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(new Error("NotFoundError"));
    await act(async () => tracks[0]!.onended?.());
    await act(async () => {});
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([RECORDING, null]);
    expect(screen.getAllByText(/The microphone stopped\. The recording up to then is saved/).length).toBeGreaterThan(0);
  });

  it("does not start again when the walk was paused", async () => {
    await start();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    });
    await act(async () => tracks[0]!.onended?.());
    await act(async () => {});
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([RECORDING, null]);
    expect(screen.getAllByText(/The microphone stopped\. The recording up to then is saved/).length).toBeGreaterThan(0);
  });
});
