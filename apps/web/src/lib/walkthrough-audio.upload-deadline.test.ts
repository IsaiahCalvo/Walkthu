// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));
vi.mock("@/app/actions/audio-actions", () => actions);

import {
  UPLOAD_STALL_MS,
  uploadDeadlineMs,
  uploadWalkthroughRecording,
} from "./walkthrough-audio";

// A PUT that never answers, but may report progress.
class HeldXhr {
  static last: HeldXhr | null = null;
  upload: { onprogress: (() => void) | null } = { onprogress: null };
  timeout = 0;
  aborted = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    HeldXhr.last = this;
  }
  open() {}
  setRequestHeader() {}
  send() {}
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
}

function prepUpload() {
  actions.createWalkthroughRecordingUploadUrlAction.mockResolvedValue({
    ok: true,
    uploadRequired: true,
    uploadUrl: "https://storage.example/put",
    storagePath: "walkthroughs/recording-1.webm",
    mimeType: "audio/webm",
  });
}

// #623: the PUT set a timeout handler but never a timeout, so a held request
// stayed pending for good and blocked Stop and the outbox behind it.
describe("recording upload gives up on a held PUT", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    HeldXhr.last = null;
  });

  it("fails as retryable after a minute with no progress", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("XMLHttpRequest", HeldXhr);
    prepUpload();
    const result = uploadWalkthroughRecording({
      recordingId: "recording-1",
      blob: new Blob(["sound"], { type: "audio/webm" }),
      mimeType: "audio/webm",
    });
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS + 1);

    await expect(result).resolves.toEqual({
      ok: false,
      reason: "Upload timed out.",
      retryable: true,
    });
    expect(HeldXhr.last!.aborted).toBe(true);
    expect(HeldXhr.last!.timeout).toBe(uploadDeadlineMs(5));
    expect(actions.attachWalkthroughRecordingStoragePathAction).not.toHaveBeenCalled();
  });

  it("keeps waiting while bytes move, then stops at the deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("XMLHttpRequest", HeldXhr);
    prepUpload();
    let settled = false;
    const result = uploadWalkthroughRecording({
      recordingId: "recording-1",
      blob: new Blob(["sound"], { type: "audio/webm" }),
      mimeType: "audio/webm",
    }).then((value) => {
      settled = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(0);
    const deadline = uploadDeadlineMs(5);
    for (let at = 0; at + 30_000 < deadline; at += 30_000) {
      HeldXhr.last!.upload.onprogress?.();
      await vi.advanceTimersByTimeAsync(30_000);
    }
    expect(settled).toBe(false);
    HeldXhr.last!.upload.onprogress?.();
    await vi.advanceTimersByTimeAsync(30_000);

    await expect(result).resolves.toMatchObject({ ok: false, retryable: true });
  });

  it("sizes the deadline to the file at a slow phone speed", () => {
    expect(uploadDeadlineMs(0)).toBe(5 * 60_000);
    // 60 MB, about an hour of speech, gets about an hour.
    expect(uploadDeadlineMs(60 * 1024 * 1024)).toBe(3_840_000);
  });
});
