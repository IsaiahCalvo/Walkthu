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
  masterAudioCaptureFailureCopy,
  persistMasterAudioCapture,
  recoverMasterAudioCaptureIntents,
} from "./masterAudioCapture";

const recordingId = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
const localPath =
  "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a";
const storagePath =
  "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a";
const fileMetadata = {
  localPath,
  fileSizeBytes: 197_520,
  contentType: "audio/mp4" as const,
};
const intent = {
  id: recordingId,
  owner_id: "owner-1",
  walkthrough_id: "wt-1",
  source_path: "file:///cache/temporary.m4a",
  local_path: localPath,
  storage_path: storagePath,
  duration_ms: 12_345,
  started_at: "2026-07-10T20:00:00.000Z",
  ended_at: "2026-07-10T20:00:12.345Z",
  recovery_attempts: 0,
  last_error_message: null,
  created_at: "2026-07-10T20:00:12.345Z",
};

beforeEach(() => {
  mocks.beginAudioCaptureIntent.mockReset().mockResolvedValue(undefined);
  mocks.copyIntoWalkthroughAudio.mockReset().mockResolvedValue(fileMetadata);
  mocks.createUuid.mockReset().mockReturnValue(recordingId);
  mocks.finalizeAudioCaptureIntent.mockReset().mockResolvedValue(recordingId);
  mocks.inspectWalkthroughAudioFile.mockReset().mockResolvedValue(null);
  mocks.listAudioCaptureIntents.mockReset().mockResolvedValue([]);
  mocks.recordAudioCaptureIntentFailure.mockReset().mockResolvedValue(undefined);
  mocks.walkthroughAudioLocalPath.mockReset().mockResolvedValue(localPath);
});

describe("mobile master audio capture persistence", () => {
  it("journals intent before copy and atomically finalizes the queued recording", async () => {
    const result = await persistMasterAudioCapture({
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourceUri: "file:///cache/temporary.m4a",
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    expect(mocks.beginAudioCaptureIntent).toHaveBeenCalledWith({
      id: recordingId,
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourcePath: "file:///cache/temporary.m4a",
      localPath,
      storagePath,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });
    expect(mocks.beginAudioCaptureIntent.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.copyIntoWalkthroughAudio.mock.invocationCallOrder[0]!,
    );
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalledWith({
      id: recordingId,
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });
    expect(result).toEqual({ recordingId, localPath });
  });

  it("recovers an intent left behind before copy", async () => {
    mocks.copyIntoWalkthroughAudio.mockRejectedValueOnce(
      new Error("crash after intent"),
    );

    await expect(
      persistMasterAudioCapture({
        ownerId: "owner-1",
        walkthroughId: "wt-1",
        sourceUri: intent.source_path,
        durationMs: intent.duration_ms,
        startedAt: intent.started_at,
        endedAt: intent.ended_at,
      }),
    ).rejects.toThrow("crash after intent");
    expect(mocks.beginAudioCaptureIntent).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();

    mocks.listAudioCaptureIntents.mockResolvedValue([intent]);
    const result = await recoverMasterAudioCaptureIntents("owner-1");

    expect(mocks.copyIntoWalkthroughAudio).toHaveBeenLastCalledWith({
      walkthroughId: "wt-1",
      recordingId,
      sourceUri: intent.source_path,
    });
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalledWith({
      id: recordingId,
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });
    expect(result).toEqual({ recovered: 1, failed: 0 });
  });

  it("finalizes an existing copied master after a crash without copying again", async () => {
    mocks.finalizeAudioCaptureIntent.mockRejectedValueOnce(
      new Error("crash after copy"),
    );
    await expect(
      persistMasterAudioCapture({
        ownerId: "owner-1",
        walkthroughId: "wt-1",
        sourceUri: intent.source_path,
        durationMs: intent.duration_ms,
        startedAt: intent.started_at,
        endedAt: intent.ended_at,
      }),
    ).rejects.toThrow("crash after copy");

    mocks.copyIntoWalkthroughAudio.mockClear();
    mocks.listAudioCaptureIntents.mockResolvedValue([intent]);
    mocks.inspectWalkthroughAudioFile.mockResolvedValue(fileMetadata);
    const result = await recoverMasterAudioCaptureIntents("owner-1");

    expect(mocks.copyIntoWalkthroughAudio).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenLastCalledWith({
      id: recordingId,
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });
    expect(result).toEqual({ recovered: 1, failed: 0 });
  });

  it("does not finalize a partial staging copy when no final master exists", async () => {
    mocks.listAudioCaptureIntents.mockResolvedValue([intent]);
    mocks.inspectWalkthroughAudioFile.mockResolvedValue(null);
    mocks.copyIntoWalkthroughAudio.mockRejectedValue(
      new Error("stale partial staging copy was discarded"),
    );

    const result = await recoverMasterAudioCaptureIntents("owner-1");

    expect(mocks.inspectWalkthroughAudioFile).toHaveBeenCalledTimes(1);
    expect(mocks.inspectWalkthroughAudioFile).toHaveBeenCalledWith(
      intent.local_path,
    );
    expect(mocks.finalizeAudioCaptureIntent).not.toHaveBeenCalled();
    expect(mocks.recordAudioCaptureIntentFailure).toHaveBeenCalledWith(
      recordingId,
      "stale partial staging copy was discarded",
    );
    expect(result).toEqual({ recovered: 0, failed: 1 });
  });

  it("only promises recovery after the final master file is durable", async () => {
    mocks.beginAudioCaptureIntent.mockRejectedValueOnce(
      new Error("local database unavailable"),
    );

    const preIntentError = await persistMasterAudioCapture({
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourceUri: intent.source_path,
      durationMs: intent.duration_ms,
      startedAt: intent.started_at,
      endedAt: intent.ended_at,
    }).catch((error: unknown) => error);

    expect(preIntentError).toMatchObject({ recoveryPending: false });
    expect(masterAudioCaptureFailureCopy(preIntentError)).toEqual({
      status: "Master audio save failed.",
      alert: "Master audio could not be saved or queued. Please record it again.",
    });

    mocks.beginAudioCaptureIntent.mockResolvedValueOnce(undefined);
    mocks.copyIntoWalkthroughAudio.mockRejectedValueOnce(
      new Error("copy interrupted"),
    );
    const postIntentError = await persistMasterAudioCapture({
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourceUri: intent.source_path,
      durationMs: intent.duration_ms,
      startedAt: intent.started_at,
      endedAt: intent.ended_at,
    }).catch((error: unknown) => error);

    expect(postIntentError).toMatchObject({ recoveryPending: false });
    expect(masterAudioCaptureFailureCopy(postIntentError)).toEqual({
      status: "Master audio save failed.",
      alert: "Master audio could not be saved or queued. Please record it again.",
    });

    mocks.copyIntoWalkthroughAudio.mockResolvedValueOnce(fileMetadata);
    mocks.finalizeAudioCaptureIntent.mockRejectedValueOnce(
      new Error("queue transaction interrupted"),
    );
    const publishedFileError = await persistMasterAudioCapture({
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourceUri: intent.source_path,
      durationMs: intent.duration_ms,
      startedAt: intent.started_at,
      endedAt: intent.ended_at,
    }).catch((error: unknown) => error);

    expect(publishedFileError).toMatchObject({ recoveryPending: true });
    expect(masterAudioCaptureFailureCopy(publishedFileError)).toEqual({
      status: "Master audio recovery pending.",
      alert: "Master audio is saved for recovery but is not queued yet.",
    });
  });

  it("recovers only capture intents owned by the active account", async () => {
    mocks.listAudioCaptureIntents.mockResolvedValue([
      intent,
      { ...intent, id: "other-audio", owner_id: "owner-2" },
    ]);

    const result = await recoverMasterAudioCaptureIntents("owner-1");

    expect(mocks.listAudioCaptureIntents).toHaveBeenCalledWith("owner-1");
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioCaptureIntent).toHaveBeenCalledWith(
      expect.objectContaining({ id: recordingId }),
    );
    expect(result).toEqual({ recovered: 1, failed: 0 });
  });
});
