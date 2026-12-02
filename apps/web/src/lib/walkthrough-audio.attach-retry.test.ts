// @vitest-environment jsdom

// #598: a server hiccup on the last upload step was stored as a refusal that
// never retried, and a try whose reply was lost then read "already has audio
// attached" and showed as failed though the walk had the file.

import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));
vi.mock("@/app/actions/audio-actions", () => actions);

import { DIFFERENT_COPY_ON_SERVER, uploadWalkthroughRecording } from "./walkthrough-audio";

const blob = new Blob(["sound"], { type: "audio/webm" });

describe("the last upload step", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("can try again after a server-side failure", async () => {
    actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
      ok: true,
      uploadRequired: false,
      uploadUrl: null,
      storagePath: "u/w/rec-1.webm",
      mimeType: "audio/webm",
    });
    actions.attachWalkthroughRecordingStoragePathAction.mockResolvedValue({
      ok: false,
      reason: "Audio upload could not be finalized.",
      retryable: true,
    });

    await expect(
      uploadWalkthroughRecording({ recordingId: "rec-1", blob, mimeType: "audio/webm" }),
    ).resolves.toEqual({ ok: false, reason: "Audio upload could not be finalized.", retryable: true });
  });

  it("still gives up on a real refusal", async () => {
    actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
      ok: true,
      uploadRequired: false,
      uploadUrl: null,
      storagePath: "u/w/rec-1.webm",
      mimeType: "audio/webm",
    });
    actions.attachWalkthroughRecordingStoragePathAction.mockResolvedValue({
      ok: false,
      reason: "Storage path does not match recording.",
    });

    await expect(
      uploadWalkthroughRecording({ recordingId: "rec-1", blob, mimeType: "audio/webm" }),
    ).resolves.toMatchObject({ ok: false, retryable: false });
  });

  it("counts a take that already has this same audio as uploaded", async () => {
    actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
      ok: false,
      reason: "Recording already has audio attached.",
      attachedStoragePath: "u/w/rec-1.webm",
      attachedSizeBytes: blob.size,
    });

    await expect(
      uploadWalkthroughRecording({ recordingId: "rec-1", blob, mimeType: "audio/webm;codecs=opus" }),
    ).resolves.toEqual({ ok: true, storagePath: "u/w/rec-1.webm", sizeBytes: blob.size, mimeType: "audio/webm" });
    expect(actions.attachWalkthroughRecordingStoragePathAction).not.toHaveBeenCalled();
  });

  // Codex on PR 603: a longer take under the same id was dropped from the
  // device because the server held a 16 KB copy.
  it.each([
    ["a different size", 16_000],
    ["no known size", null],
  ])("keeps the local take when the server copy has %s", async (_label, attachedSizeBytes) => {
    actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
      ok: false,
      reason: "Recording already has audio attached.",
      attachedStoragePath: "u/w/rec-1.webm",
      attachedSizeBytes,
    });

    await expect(
      uploadWalkthroughRecording({ recordingId: "rec-1", blob, mimeType: "audio/webm" }),
    ).resolves.toEqual({ ok: false, reason: DIFFERENT_COPY_ON_SERVER, retryable: false });
  });
});
