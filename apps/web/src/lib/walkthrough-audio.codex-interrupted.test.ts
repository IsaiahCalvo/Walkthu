import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));

import { startWalkthroughRecorder } from "./walkthrough-audio";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("settles Stop when the mic stream ended before the user pressed it", async () => {
  vi.useFakeTimers();
  let endInput!: () => void;
  class InterruptedRecorder {
    static isTypeSupported = () => true;
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = "recording";
      endInput = () => this.stop();
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["captured sound"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", InterruptedRecorder);
  const handle = startWalkthroughRecorder({
    stream: {} as MediaStream,
    recordingId: "test-take",
  });

  // Model native track loss: the final chunk and stop event arrive before the click.
  endInput();
  expect(handle.snapshot()?.blob.size).toBeGreaterThan(0);

  let outcome = "still waiting for Stop";
  void handle.finish().then(
    (result) => { outcome = result.ok ? "audio returned" : "error returned"; },
    () => { outcome = "error returned"; },
  );
  await vi.advanceTimersByTimeAsync(60_000);
  expect(outcome).not.toBe("still waiting for Stop");
});
