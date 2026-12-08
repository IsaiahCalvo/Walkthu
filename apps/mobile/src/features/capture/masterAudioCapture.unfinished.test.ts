import { beforeEach, describe, expect, it, vi } from "vitest";

// Walkthu #939: killing the app mid-take left an M4A with no index (moov).
// Recovery queued it with 0 ms and it uploaded as an unplayable file.

const mocks = vi.hoisted(() => ({
  beginAudioCaptureIntent: vi.fn(),
  copyIntoWalkthroughAudio: vi.fn(),
  createUuid: vi.fn(),
  markAudioCaptureIntentUnfinished: vi.fn(),
  finalizeAudioCaptureIntent: vi.fn(),
  inspectWalkthroughAudioFile: vi.fn(),
  listAudioCaptureIntents: vi.fn(),
  recordAudioCaptureIntentFailure: vi.fn(),
  walkthroughAudioLocalPath: vi.fn(),
}));

vi.mock("@/lib/ids", () => ({ createUuid: mocks.createUuid }));

vi.mock("@/storage/localDatabase", () => ({
  beginAudioCaptureIntent: mocks.beginAudioCaptureIntent,
  markAudioCaptureIntentUnfinished: mocks.markAudioCaptureIntentUnfinished,
  finalizeAudioCaptureIntent: mocks.finalizeAudioCaptureIntent,
  listAudioCaptureIntents: mocks.listAudioCaptureIntents,
  recordAudioCaptureIntentFailure: mocks.recordAudioCaptureIntentFailure,
}));

vi.mock("@/storage/walkthroughFiles", () => ({
  copyIntoWalkthroughAudio: mocks.copyIntoWalkthroughAudio,
  inspectWalkthroughAudioFile: mocks.inspectWalkthroughAudioFile,
  walkthroughAudioLocalPath: mocks.walkthroughAudioLocalPath,
}));

import { recoverMasterAudioCaptureIntents } from "./masterAudioCapture";
import { onUnfinishedTakes } from "./unfinishedTakes";

const recordingId = "5a1c33e2-7f43-4d0b-9a55-0e3f0f9c2b11";
const localPath = `file:///documents/walkthroughs/wt-1/audio/${recordingId}.m4a`;

const intent = {
  id: recordingId,
  owner_id: "owner-1",
  walkthrough_id: "wt-1",
  source_path: "file:///cache/live.m4a",
  local_path: localPath,
  storage_path: `owner-1/walkthroughs/wt-1/recording-uploads/${recordingId}.m4a`,
  duration_ms: 0,
  started_at: "2026-12-08T04:00:00.000Z",
  ended_at: "2026-12-08T04:00:00.000Z",
  recovery_attempts: 0,
  last_error_message: null,
  created_at: "2026-12-08T04:00:00.000Z",
};

let notices: number[] = [];
let stopListening = () => {};

beforeEach(() => {
  stopListening();
  notices = [];
  stopListening = onUnfinishedTakes((count) => notices.push(count));
  mocks.beginAudioCaptureIntent.mockReset().mockResolvedValue(undefined);
  mocks.copyIntoWalkthroughAudio.mockReset().mockResolvedValue({
    localPath,
    fileSizeBytes: 326_000,
    contentType: "audio/mp4" as const,
  });
  mocks.createUuid.mockReset().mockReturnValue(recordingId);
  mocks.markAudioCaptureIntentUnfinished.mockReset().mockResolvedValue(undefined);
  mocks.finalizeAudioCaptureIntent.mockReset().mockResolvedValue(recordingId);
  mocks.inspectWalkthroughAudioFile.mockReset().mockResolvedValue(null);
  mocks.listAudioCaptureIntents.mockReset().mockResolvedValue([intent]);
  mocks.recordAudioCaptureIntentFailure.mockReset().mockResolvedValue(undefined);
  mocks.walkthroughAudioLocalPath.mockReset().mockResolvedValue(localPath);
});

describe("a take cut off by the app being killed (#939)", () => {
  it("is never queued for upload, is set aside (record kept), and the person is told", async () => {
    const result = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => null,
      inspectLayout: async () => "unfinished",
    });
    expect(result).toEqual({ recovered: 0, failed: 1 });
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();
    expect(mocks.markAudioCaptureIntentUnfinished).toHaveBeenCalledWith(recordingId);
    expect(notices).toEqual([1]);
  });

  it("is dropped when its length reads as 0 ms too", async () => {
    await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => 0,
      inspectLayout: async () => "unfinished",
    });
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();
    expect(notices).toEqual([1]);
  });

  it("is not checked again when its length reads fine", async () => {
    const inspectLayout = vi.fn(async () => "unfinished" as const);
    const result = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => 23_000,
      inspectLayout,
    });
    expect(result).toEqual({ recovered: 1, failed: 0 });
    expect(inspectLayout).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("still queues a finished file whose length could not be read", async () => {
    const result = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => null,
      inspectLayout: async () => "finished",
    });
    expect(result).toEqual({ recovered: 1, failed: 0 });
    expect(mocks.markAudioCaptureIntentUnfinished).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("is skipped on later opens, with no second notice", async () => {
    mocks.listAudioCaptureIntents.mockResolvedValue([
      { ...intent, last_error_message: "unfinished-take" },
    ]);
    const inspectLayout = vi.fn(async () => "unfinished" as const);
    const result = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => null,
      inspectLayout,
    });
    expect(result).toEqual({ recovered: 0, failed: 0 });
    expect(mocks.copyIntoWalkthroughAudio).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();
    expect(mocks.markAudioCaptureIntentUnfinished).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("keeps the take when the file cannot be read at all", async () => {
    const result = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => null,
      inspectLayout: async () => {
        throw new Error("read failed");
      },
    });
    expect(result).toEqual({ recovered: 1, failed: 0 });
    expect(mocks.markAudioCaptureIntentUnfinished).not.toHaveBeenCalled();
  });
});
