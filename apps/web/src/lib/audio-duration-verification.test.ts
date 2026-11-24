import { describe, expect, it, vi } from "vitest";
import { verifyCloudAudioDuration } from "./audio-duration-verification";

describe("verifyCloudAudioDuration", () => {
  it("fails closed when ffprobe is not configured", async () => {
    const result = await verifyCloudAudioDuration({
      blob: new Blob(["audio"]),
      storagePath: "owner/walkthroughs/walk/recordings/rec.webm",
      expectedDurationMs: 30_000,
      env: {},
    });

    expect(result).toEqual({
      ok: false,
      reason:
        "Cloud transcription requires server-side audio duration verification. Configure WALKTHROUGH_FFPROBE_BIN before enabling cloud transcription.",
      notConfigured: true,
    });
  });

  it("accepts audio within the expected duration tolerance", async () => {
    const spawnProcess = vi.fn(async () => ({
      code: 0,
      stdout: "32.1\n",
      stderr: "",
    }));

    const result = await verifyCloudAudioDuration({
      blob: new Blob(["audio"]),
      storagePath: "owner/walkthroughs/walk/recordings/rec.webm",
      expectedDurationMs: 30_000,
      env: { WALKTHROUGH_FFPROBE_BIN: "ffprobe" },
      spawnProcess,
    });

    expect(result).toEqual({ ok: true, durationMs: 32_100 });
    expect(spawnProcess).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "ffprobe",
        args: expect.arrayContaining([
          "-show_entries",
          "format=duration",
        ]),
        timeoutMs: 30_000,
      }),
    );
  });

  it("rejects audio that materially exceeds the server-recorded duration", async () => {
    const result = await verifyCloudAudioDuration({
      blob: new Blob(["audio"]),
      storagePath: "owner/walkthroughs/walk/recordings/rec.webm",
      expectedDurationMs: 30_000,
      env: { WALKTHROUGH_FFMPEG_BIN: "/usr/local/bin/ffmpeg" },
      spawnProcess: vi.fn(async () => ({
        code: 0,
        stdout: "180\n",
        stderr: "",
      })),
    });

    expect(result).toEqual({
      ok: false,
      reason:
        "Uploaded audio duration does not match the recording duration. Re-record or contact support.",
    });
  });

  it("requires a positive server-recorded duration", async () => {
    const result = await verifyCloudAudioDuration({
      blob: new Blob(["audio"]),
      storagePath: "owner/walkthroughs/walk/recordings/rec.webm",
      expectedDurationMs: null,
      env: { WALKTHROUGH_FFPROBE_BIN: "ffprobe" },
    });

    expect(result).toEqual({
      ok: false,
      reason: "Cloud transcription requires a server-recorded audio duration.",
    });
  });
});
