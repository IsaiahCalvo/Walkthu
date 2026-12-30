// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));
vi.mock("@/app/actions/audio-actions", () => actions);

import { setRecordingQuality } from "./recording-quality";
import { startWalkthroughRecorder } from "./walkthrough-audio";

class FakeRecorder {
  static isTypeSupported = () => true;
  state: "inactive" | "recording" | "paused" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["sound"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

describe("walkthrough recorder upload", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("records at the quality picked in Settings", () => {
    const rates: unknown[] = [];
    vi.stubGlobal(
      "MediaRecorder",
      class extends FakeRecorder {
        constructor(_stream: MediaStream, options: MediaRecorderOptions) {
          super();
          rates.push(options.audioBitsPerSecond);
        }
      },
    );
    for (const quality of ["std", "low", "high"] as const) {
      setRecordingQuality(quality);
      startWalkthroughRecorder({ stream: {} as MediaStream, recordingId: "recording-1" }).abort();
    }
    setRecordingQuality("std");
    expect(rates).toEqual([64_000, 32_000, 128_000]);
  });

  it("returns a failure instead of throwing when the server can't be reached", async () => {
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    actions.createWalkthroughRecordingUploadUrlAction.mockRejectedValue(
      new Error("Failed to fetch"),
    );
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "recording-1",
    });

    await expect(handle.stopAndUpload()).resolves.toEqual({
      ok: false,
      reason: "We can’t reach the server. Check your connection and try again.",
    });
    expect(actions.attachWalkthroughRecordingStoragePathAction).not.toHaveBeenCalled();
  });

  it("returns a failure when finishing the upload can't reach the server", async () => {
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
      ok: true,
      uploadRequired: false,
      storagePath: "walkthroughs/recording-1.webm",
      mimeType: "audio/webm",
    });
    actions.attachWalkthroughRecordingStoragePathAction.mockRejectedValue(
      new Error("Failed to fetch"),
    );
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "recording-1",
    });

    await expect(handle.stopAndUpload()).resolves.toEqual({
      ok: false,
      reason: "We can’t reach the server. Check your connection and try again.",
    });
  });
});
