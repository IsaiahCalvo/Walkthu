// @vitest-environment jsdom

// KAL-1005: Mark Audio Range during a walk saved 0:00 to 0:00, because the
// recording this screen had just started had no start time.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  attach: vi.fn(async () => ({ ok: true, rangeId: "range-1" })),
  ok: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: vi.fn(async () => ({ ok: true, recordingId: "rec-live" })),
  endWalkthroughRecordingAction: mocks.ok,
  pauseWalkthroughRecordingAction: mocks.ok,
  resumeWalkthroughRecordingAction: mocks.ok,
  attachNodeAudioRangeAction: mocks.attach,
  deleteAudioRangeAction: mocks.ok,
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: () => ({
    pause: vi.fn(),
    resume: vi.fn(),
    finish: vi.fn(async () => ({ ok: false, reason: "none" })),
    abort: vi.fn(),
    snapshot: vi.fn(() => null),
  }),
  uploadWalkthroughRecording: vi.fn(),
}));
vi.mock("@/lib/pending-recordings", () => ({
  flushPendingRecordings: vi.fn(async () => []),
  keepPendingRecording: vi.fn(async () => true),
  PENDING_RECORDINGS_RETRY_EVENT: "retry",
  pendingRecordingFileName: vi.fn(),
  requestPendingRecordingsRetry: vi.fn(),
  saveRecordingToDevice: vi.fn(),
}));
vi.mock("./pin-layer/use-audio-range-history", () => ({
  showAudioRangeLocally: vi.fn(),
  useRecordAudioRangeHistory: () => vi.fn(),
}));

import { AudioRangeControls } from "./pin-layer/audio-range-controls";
import { RecordingToggle } from "./recording-toggle";
import { useViewerAudioSession } from "./use-viewer-audio-session";
import { ViewerActiveStateProvider } from "./viewer-active-state";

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

function Walk() {
  const session = useViewerAudioSession({
    walkthroughId: "walk-1",
    initialActiveRecording: null,
    initialAudioRecordings: [],
    initialLatestCompletedRecording: null,
  });
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <RecordingToggle
        walkthroughId="walk-1"
        activeRecordingId={session.activeRecordingId}
        activeRecordingPausedAt={session.activeRecordingPausedAt}
        onActiveRecordingChange={session.setActiveRecordingId}
        onActiveRecordingPausedChange={session.handleActiveRecordingPausedChange}
      />
      <AudioRangeControls
        nodeId="node-1"
        activeRecording={session.activeRecordingForUi}
        latestCompletedRecording={null}
        audioRanges={[]}
      />
    </ViewerActiveStateProvider>
  );
}

const press = (name: RegExp) =>
  act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name })[0]!);
  });

beforeEach(() => {
  window.localStorage.setItem("walkthrough.flag.multi-device-recording", "0");
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-24T10:00:00.000Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.removeItem("walkthrough.flag.multi-device-recording");
});

const at = (seconds: number) =>
  vi.setSystemTime(new Date(Date.parse("2026-12-24T10:00:00.000Z") + seconds * 1000));

it("saves a range at the recording's own time, with the pause left out", async () => {
  render(<Walk />);
  await press(/start/i);
  at(20);
  await press(/pause/i);
  at(80);
  await press(/resume/i);
  at(90);
  await press(/mark audio range/i);
  at(97);
  await press(/end audio range/i);

  expect(mocks.attach).toHaveBeenCalledWith({
    recordingId: "rec-live",
    nodeId: "node-1",
    startMs: 30_000,
    endMs: 37_000,
  });
});
