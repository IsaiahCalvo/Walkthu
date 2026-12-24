// @vitest-environment jsdom

// #596: a screen that did not start the open take has no mic on it. Its
// Pause and Stop cut the other screen's take short, so it shows none.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { announcePendingRecordingUploaded } from "@/lib/pending-recording-events";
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

describe("a take another screen is making (#596)", () => {
  it("shows it as recording elsewhere, with no Pause or Stop", () => {
    render(<Harness initialActive={RECORDING} />);
    expect(screen.getByTestId("recording-elsewhere").textContent).toContain("Recording on another screen");
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop Walkthrough" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(mocks.endAction).not.toHaveBeenCalled();
  });

  it("ends it only after the person confirms", async () => {
    render(<Harness initialActive={RECORDING} />);
    fireEvent.click(screen.getByRole("button", { name: "End it" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await act(async () => {});
    expect(mocks.endAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "End it" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    await act(async () => {});
    expect(mocks.endAction).toHaveBeenCalledWith({ recordingId: RECORDING });
    expect(await screen.findByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("gives Start back once this device has saved the take a crash left open (KAL-1005)", async () => {
    render(<Harness initialActive={RECORDING} />);
    await act(async () => announcePendingRecordingUploaded("33333333-3333-4333-8333-333333333333"));
    expect(screen.getByTestId("recording-elsewhere")).toBeTruthy();

    await act(async () => announcePendingRecordingUploaded(RECORDING));
    expect(screen.queryByTestId("recording-elsewhere")).toBeNull();
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(mocks.endAction).not.toHaveBeenCalled();
  });

  it("keeps Pause and Stop for the take this screen started", async () => {
    render(<Harness initialActive={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop Walkthrough" })).toBeTruthy();
    expect(screen.queryByTestId("recording-elsewhere")).toBeNull();
  });
});
