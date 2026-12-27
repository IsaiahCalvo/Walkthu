import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { transcribeAudioBlobWithLocalWhisper, transcribeAudioFileWithLocalWhisper } from "./local-transcription";

describe("transcribeAudioFileWithLocalWhisper", () => {
  it("does not create a fake transcript when the offline pack is missing", async () => {
    const result = await transcribeAudioFileWithLocalWhisper({
      audioPath: "recording.webm",
      outputBasePath: "transcript",
      env: {},
      spawnProcess: vi.fn(),
    });

    expect(result).toEqual({
      ok: false,
      reason:
        "Offline transcription isn’t set up here. Your recording is saved.",
    });
  });

  it("runs the configured local Whisper command and reads the transcript file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "walkthrough-transcription-test-"));
    const outputBasePath = join(dir, "recording");
    const transcriptPath = `${outputBasePath}.txt`;

    const spawnProcess = vi.fn(async ({ args }) => {
      expect(args).toContain("recording.webm");
      expect(args).toContain("model.bin");
      await writeFile(transcriptPath, "Follow up with the electrician.\n", "utf8");
      return { code: 0, stdout: "", stderr: "" };
    });

    try {
      const result = await transcribeAudioFileWithLocalWhisper({
        audioPath: "recording.webm",
        outputBasePath,
        env: {
          WALKTHROUGH_WHISPER_BIN: "whisper-cli",
          WALKTHROUGH_WHISPER_MODEL: "model.bin",
        },
        spawnProcess,
      });

      expect(result).toEqual({
        ok: true,
        text: "Follow up with the electrician.",
      });
      await expect(readFile(transcriptPath, "utf8")).resolves.toContain(
        "electrician",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("adds the configured local Whisper device flag", async () => {
    const dir = await mkdtemp(join(tmpdir(), "walkthrough-transcription-test-"));
    const outputBasePath = join(dir, "recording");
    const transcriptPath = `${outputBasePath}.txt`;

    const spawnProcess = vi.fn(async ({ args }) => {
      expect(args).toContain("--device");
      expect(args).toContain("mps");
      await writeFile(transcriptPath, "Check main panel access.\n", "utf8");
      return { code: 0, stdout: "", stderr: "" };
    });

    try {
      await expect(
        transcribeAudioFileWithLocalWhisper({
          audioPath: "recording.webm",
          outputBasePath,
          env: {
            WALKTHROUGH_WHISPER_BIN: "whisper-cli",
            WALKTHROUGH_WHISPER_MODEL: "ggml-large-v3-turbo.bin",
            WALKTHROUGH_WHISPER_DEVICE: "mps",
          },
          spawnProcess,
        }),
      ).resolves.toEqual({
        ok: true,
        text: "Check main panel access.",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("transcribeAudioBlobWithLocalWhisper", () => {
  it("makes no temporary file without the offline pack: Cloudflare has none", async () => {
    const blob = new Blob(["audio"]);
    const read = vi.spyOn(blob, "arrayBuffer");
    await expect(
      transcribeAudioBlobWithLocalWhisper({ recordingId: "r1", storagePath: "a.webm", blob }),
    ).resolves.toMatchObject({ ok: false, reason: expect.stringContaining("isn’t set up here") });
    expect(read).not.toHaveBeenCalled();
  });
});
