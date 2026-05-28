import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { transcribeAudioFileWithLocalWhisper } from "./local-transcription";

describe("local transcription audio normalization", () => {
  it("normalizes through ffmpeg before local Whisper when ffmpeg is configured", async () => {
    const dir = await mkdtemp(join(tmpdir(), "walkthrough-ffmpeg-test-"));
    const outputBasePath = join(dir, "recording");
    const transcriptPath = `${outputBasePath}.txt`;
    const calls: Array<{ command: string; args: string[] }> = [];

    const spawnProcess = vi.fn(async ({ command, args }) => {
      calls.push({ command, args });
      if (command === "ffmpeg") {
        expect(args).toContain("-ac");
        expect(args).toContain("1");
        expect(args).toContain("-ar");
        expect(args).toContain("16000");
        return { code: 0, stdout: "", stderr: "" };
      }
      expect(args).toContain(join(dir, "recording-normalized.wav"));
      await writeFile(transcriptPath, "Check main panel access.\n", "utf8");
      return { code: 0, stdout: "", stderr: "" };
    });

    try {
      const result = await transcribeAudioFileWithLocalWhisper({
        audioPath: join(dir, "recording.webm"),
        outputBasePath,
        env: {
          WALKTHROUGH_FFMPEG_BIN: "ffmpeg",
          WALKTHROUGH_WHISPER_BIN: "whisper-cli",
          WALKTHROUGH_WHISPER_MODEL: "model.bin",
        },
        spawnProcess,
      });

      expect(result).toEqual({ ok: true, text: "Check main panel access." });
      expect(calls.map((call) => call.command)).toEqual(["ffmpeg", "whisper-cli"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
