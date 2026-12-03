import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  beginAudioCaptureIntent: vi.fn(),
  copyIntoWalkthroughAudio: vi.fn(),
  createUuid: vi.fn(),
  finalizeAudioCaptureIntent: vi.fn(),
  inspectWalkthroughAudioFile: vi.fn(),
  listAudioCaptureIntents: vi.fn(),
  recordAudioCaptureIntentFailure: vi.fn(),
  walkthroughAudioLocalPath: vi.fn(),
}));

vi.mock("@/lib/ids", () => ({
  createUuid: mocks.createUuid,
}));

vi.mock("@/storage/localDatabase", () => ({
  beginAudioCaptureIntent: mocks.beginAudioCaptureIntent,
  finalizeAudioCaptureIntent: mocks.finalizeAudioCaptureIntent,
  listAudioCaptureIntents: mocks.listAudioCaptureIntents,
  recordAudioCaptureIntentFailure: mocks.recordAudioCaptureIntentFailure,
}));

vi.mock("@/storage/walkthroughFiles", () => ({
  copyIntoWalkthroughAudio: mocks.copyIntoWalkthroughAudio,
  inspectWalkthroughAudioFile: mocks.inspectWalkthroughAudioFile,
  walkthroughAudioLocalPath: mocks.walkthroughAudioLocalPath,
}));

import {
  clearActiveRecordingId,
  markActiveRecordingId,
  recoverMasterAudioCaptureIntents,
} from "./masterAudioCapture";

const recordingId = "928d69cc-10d0-45bb-a47a-b447a52c26b9";
const localPath = `file:///documents/walkthroughs/wt-1/audio/${recordingId}.m4a`;
const storagePath = `owner-1/walkthroughs/wt-1/recording-uploads/${recordingId}.m4a`;

beforeEach(() => {
  clearActiveRecordingId(recordingId);
  mocks.beginAudioCaptureIntent.mockReset().mockResolvedValue(undefined);
  mocks.copyIntoWalkthroughAudio.mockReset().mockResolvedValue({
    localPath,
    fileSizeBytes: 84_000,
    contentType: "audio/mp4" as const,
  });
  mocks.createUuid.mockReset().mockReturnValue(recordingId);
  mocks.finalizeAudioCaptureIntent.mockReset().mockResolvedValue(recordingId);
  mocks.inspectWalkthroughAudioFile.mockReset().mockResolvedValue(null);
  mocks.listAudioCaptureIntents.mockReset().mockResolvedValue([]);
  mocks.recordAudioCaptureIntentFailure.mockReset().mockResolvedValue(undefined);
  mocks.walkthroughAudioLocalPath.mockReset().mockResolvedValue(localPath);
});

describe("forced-exit provisional intent recovery (#624, #634)", () => {
  it("skips a live active recording and recovers it with file-measured duration after forced exit", async () => {
    const provisionalIntent = {
      id: recordingId,
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      source_path: "file:///cache/live.m4a",
      local_path: localPath,
      storage_path: storagePath,
      duration_ms: 0,
      started_at: "2026-12-02T18:00:00.000Z",
      ended_at: "2026-12-02T18:00:00.000Z",
      recovery_attempts: 0,
      last_error_message: null,
      created_at: "2026-12-02T18:00:00.000Z",
    };
    mocks.listAudioCaptureIntents.mockResolvedValue([provisionalIntent]);

    // While still actively recording, recovery does not finalize it prematurely.
    markActiveRecordingId(recordingId);
    const duringRecording = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => 14_500,
    });
    expect(duringRecording).toEqual({ recovered: 0, failed: 0 });
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();

    // After forced exit and relaunch, active set is empty; recovery copies the file,
    // measures its real duration, updates the intent, and finalizes it for upload.
    clearActiveRecordingId(recordingId);
    const afterRelaunch = await recoverMasterAudioCaptureIntents("owner-1", {
      measureDurationMs: async () => 14_500,
    });
    expect(afterRelaunch).toEqual({ recovered: 1, failed: 0 });
    expect(mocks.beginAudioCaptureIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: recordingId,
        durationMs: 14_500,
        endedAt: "2026-12-02T18:00:14.500Z",
      }),
    );
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalledWith({
      id: recordingId,
      fileSizeBytes: 84_000,
      contentType: "audio/mp4",
    });
  });
});
