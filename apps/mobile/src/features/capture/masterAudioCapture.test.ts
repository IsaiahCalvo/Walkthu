import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  copyIntoWalkthroughAudio: vi.fn(),
  createAudioRecording: vi.fn(),
  createUuid: vi.fn(),
}));

vi.mock("@/lib/ids", () => ({
  createUuid: mocks.createUuid,
}));

vi.mock("@/storage/localDatabase", () => ({
  createAudioRecording: mocks.createAudioRecording,
}));

vi.mock("@/storage/walkthroughFiles", () => ({
  copyIntoWalkthroughAudio: mocks.copyIntoWalkthroughAudio,
}));

import { persistMasterAudioCapture } from "./masterAudioCapture";

beforeEach(() => {
  mocks.createUuid.mockReset().mockReturnValue(
    "818d69cc-10d0-45bb-a47a-b447a52c26b4",
  );
  mocks.copyIntoWalkthroughAudio.mockReset().mockResolvedValue({
    localPath:
      "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
    fileSizeBytes: 197_520,
    contentType: "audio/mp4",
  });
  mocks.createAudioRecording.mockReset().mockResolvedValue(
    "818d69cc-10d0-45bb-a47a-b447a52c26b4",
  );
});

describe("mobile master audio capture persistence", () => {
  it("copies the local master and queues its deterministic remote attachment", async () => {
    const result = await persistMasterAudioCapture({
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourceUri: "file:///cache/temporary.m4a",
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    expect(mocks.copyIntoWalkthroughAudio).toHaveBeenCalledWith({
      walkthroughId: "wt-1",
      recordingId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      sourceUri: "file:///cache/temporary.m4a",
    });
    expect(mocks.createAudioRecording).toHaveBeenCalledWith({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath:
        "owner-1/walkthroughs/wt-1/recordings/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      durationMs: 12_345,
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });
    expect(result).toEqual({
      recordingId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
    });
  });
});
