import { beforeEach, describe, expect, it, vi } from "vitest";

const fileSystemMock = vi.hoisted(() => ({
  copyAsync: vi.fn(),
  deleteAsync: vi.fn(),
  getInfoAsync: vi.fn(),
  makeDirectoryAsync: vi.fn(),
  moveAsync: vi.fn(),
  writeAsStringAsync: vi.fn(),
}));

vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///documents/",
  ...fileSystemMock,
}));

import {
  copyIntoWalkthroughAudio,
  inspectWalkthroughAudioFile,
  walkthroughAudioLocalPath,
} from "./walkthroughFiles";

beforeEach(() => {
  fileSystemMock.copyAsync.mockReset().mockResolvedValue(undefined);
  fileSystemMock.deleteAsync.mockReset().mockResolvedValue(undefined);
  fileSystemMock.getInfoAsync.mockReset().mockResolvedValue({
    exists: true,
    isDirectory: false,
    uri: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    size: 197_520,
    modificationTime: 1,
  });
  fileSystemMock.makeDirectoryAsync.mockReset().mockResolvedValue(undefined);
  fileSystemMock.moveAsync.mockReset().mockResolvedValue(undefined);
  fileSystemMock.writeAsStringAsync.mockReset().mockResolvedValue(undefined);
});

describe("mobile walkthrough audio files", () => {
  it("reserves a deterministic local path before copy begins", async () => {
    await expect(
      walkthroughAudioLocalPath({
        walkthroughId: "wt-1",
        recordingId: "audio-1",
      }),
    ).resolves.toBe(
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    );
  });

  it("copies each master recording to an id-specific durable path with file metadata", async () => {
    const result = await copyIntoWalkthroughAudio({
      walkthroughId: "wt-1",
      recordingId: "audio-1",
      sourceUri: "file:///cache/temporary.m4a",
    });

    expect(fileSystemMock.deleteAsync).toHaveBeenNthCalledWith(
      1,
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
      { idempotent: true },
    );
    expect(fileSystemMock.copyAsync).toHaveBeenCalledWith({
      from: "file:///cache/temporary.m4a",
      to: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
    });
    expect(fileSystemMock.getInfoAsync).toHaveBeenNthCalledWith(
      1,
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
    );
    expect(fileSystemMock.moveAsync).toHaveBeenCalledWith({
      from: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
      to: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    });
    expect(fileSystemMock.getInfoAsync).toHaveBeenNthCalledWith(
      2,
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    );
    expect(result).toEqual({
      localPath: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });
  });

  it("rejects an empty copied recording before it can be queued", async () => {
    fileSystemMock.getInfoAsync.mockResolvedValue({
      exists: true,
      isDirectory: false,
      uri: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
      size: 0,
      modificationTime: 1,
    });

    await expect(
      copyIntoWalkthroughAudio({
        walkthroughId: "wt-1",
        recordingId: "audio-1",
        sourceUri: "file:///cache/temporary.m4a",
      }),
    ).rejects.toThrow("Recorded audio file is empty");
    expect(fileSystemMock.moveAsync).not.toHaveBeenCalled();
    expect(fileSystemMock.deleteAsync).toHaveBeenLastCalledWith(
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
      { idempotent: true },
    );
  });

  it("never publishes or inspects a nonempty partial staging copy as the final master", async () => {
    fileSystemMock.copyAsync.mockRejectedValueOnce(
      new Error("crash left a partial staging file"),
    );

    await expect(
      copyIntoWalkthroughAudio({
        walkthroughId: "wt-1",
        recordingId: "audio-1",
        sourceUri: "file:///cache/temporary.m4a",
      }),
    ).rejects.toThrow("partial staging");

    expect(fileSystemMock.deleteAsync).toHaveBeenNthCalledWith(
      1,
      "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a.staging",
      { idempotent: true },
    );
    expect(fileSystemMock.moveAsync).not.toHaveBeenCalled();
    expect(fileSystemMock.getInfoAsync).not.toHaveBeenCalled();
    expect(fileSystemMock.deleteAsync).toHaveBeenCalledTimes(2);
  });

  it("inspects an already copied master without rewriting it", async () => {
    await expect(
      inspectWalkthroughAudioFile(
        "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
      ),
    ).resolves.toEqual({
      localPath: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });
    expect(fileSystemMock.copyAsync).not.toHaveBeenCalled();
  });
});
