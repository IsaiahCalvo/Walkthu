import { beforeEach, describe, expect, it, vi } from "vitest";

const fileSystemMock = vi.hoisted(() => ({
  copyAsync: vi.fn(),
  getInfoAsync: vi.fn(),
  makeDirectoryAsync: vi.fn(),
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
  fileSystemMock.getInfoAsync.mockReset().mockResolvedValue({
    exists: true,
    isDirectory: false,
    uri: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    size: 197_520,
    modificationTime: 1,
  });
  fileSystemMock.makeDirectoryAsync.mockReset().mockResolvedValue(undefined);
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

    expect(fileSystemMock.copyAsync).toHaveBeenCalledWith({
      from: "file:///cache/temporary.m4a",
      to: "file:///documents/walkthroughs/wt-1/audio/audio-1.m4a",
    });
    expect(fileSystemMock.getInfoAsync).toHaveBeenCalledWith(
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
