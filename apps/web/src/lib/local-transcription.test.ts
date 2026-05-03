import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { transcribeAudioFileWithLocalWhisper } from "./local-transcription";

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
        "Offline Transcription Pack is not installed. Set WALKTHROUGH_WHISPER_BIN and WALKTHROUGH_WHISPER_MODEL to enable local transcription.",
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
});
