// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));
vi.mock("@/app/actions/audio-actions", () => actions);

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
      reason: "Couldn't reach the server.",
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
      reason: "Couldn't reach the server.",
    });
  });
});
