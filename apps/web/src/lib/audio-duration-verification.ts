import "server-only";

import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";

type Env = Record<string, string | undefined>;

type SpawnProcessInput = {
  command: string;
  args: string[];
  timeoutMs: number;
};

type SpawnProcessOutput = {
  code: number | null;
  stdout: string;
  stderr: string;
};

export type VerifyCloudAudioDurationInput = {
  blob: Blob;
  storagePath: string;
  expectedDurationMs: number | null | undefined;
  env?: Env;
  spawnProcess?: (input: SpawnProcessInput) => Promise<SpawnProcessOutput>;
};

export type VerifyCloudAudioDurationResult =
  | { ok: true; durationMs: number }
  | { ok: false; reason: string; notConfigured?: true };

const DEFAULT_FFPROBE_TIMEOUT_MS = 30_000;
const DEFAULT_ALLOWED_OVERAGE_MS = 30_000;
const DEFAULT_ALLOWED_OVERAGE_RATIO = 0.15;

export async function verifyCloudAudioDuration(
  input: VerifyCloudAudioDurationInput,
): Promise<VerifyCloudAudioDurationResult> {
  const expectedDurationMs = finitePositiveNumber(input.expectedDurationMs);
  if (expectedDurationMs === null) {
    return {
      ok: false,
      reason: "Cloud transcription requires a server-recorded audio duration.",
    };
  }

  const env = input.env ?? process.env;
  const command = ffprobeCommand(env);
  if (!command) {
    return {
      ok: false,
      reason:
        "Cloud transcription requires server-side audio duration verification. Configure WALKTHROUGH_FFPROBE_BIN before enabling cloud transcription.",
      notConfigured: true,
    };
  }

  const tempDir = await mkdtemp(
    join(/* turbopackIgnore: true */ tmpdir(), "walkthrough-audio-probe-"),
  );
  const extension = extname(input.storagePath) || ".audio";
  const audioPath = join(/* turbopackIgnore: true */ tempDir, `recording${extension}`);

  try {
    await writeFile(
      /* turbopackIgnore: true */ audioPath,
      Buffer.from(await input.blob.arrayBuffer()),
    );

    const probe = await (input.spawnProcess ?? spawnProcess)({
      command,
      args: [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        audioPath,
      ],
      timeoutMs: positiveInteger(
        env.WALKTHROUGH_FFPROBE_TIMEOUT_MS,
        DEFAULT_FFPROBE_TIMEOUT_MS,
      ),
    });
    if (probe.code !== 0) {
      const reason =
        probe.stderr.trim() ||
        probe.stdout.trim() ||
        "Could not verify audio duration.";
      return { ok: false, reason };
    }

    const actualSeconds = Number.parseFloat(probe.stdout.trim());
    const actualDurationMs = finitePositiveNumber(actualSeconds * 1000);
    if (actualDurationMs === null) {
      return { ok: false, reason: "Could not verify audio duration." };
    }

    const allowedOverageMs = Math.max(
      positiveInteger(
        env.WALKTHROUGH_AI_MAX_AUDIO_DURATION_OVERAGE_MS,
        DEFAULT_ALLOWED_OVERAGE_MS,
      ),
      Math.ceil(expectedDurationMs * DEFAULT_ALLOWED_OVERAGE_RATIO),
    );
    if (actualDurationMs > expectedDurationMs + allowedOverageMs) {
      return {
        ok: false,
        reason:
          "Uploaded audio duration does not match the recording duration. Re-record or contact support.",
      };
    }

    return { ok: true, durationMs: Math.ceil(actualDurationMs) };
  } finally {
    await rm(/* turbopackIgnore: true */ tempDir, {
      recursive: true,
      force: true,
    });
  }
}

function ffprobeCommand(env: Env): string | null {
  const explicit = env.WALKTHROUGH_FFPROBE_BIN ?? env.FFPROBE_BIN;
  if (explicit?.trim()) return explicit.trim();

  const ffmpeg = env.WALKTHROUGH_FFMPEG_BIN ?? env.FFMPEG_BIN;
  if (!ffmpeg?.trim()) return null;

  const trimmed = ffmpeg.trim();
  const commandName = basename(trimmed);
  if (!commandName.includes("ffmpeg")) return null;
  return join(dirname(trimmed), commandName.replace("ffmpeg", "ffprobe"));
}

function finitePositiveNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function spawnProcess(input: SpawnProcessInput): Promise<SpawnProcessOutput> {
  return new Promise((resolve) => {
    const child = spawn(input.command, input.args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({
        code: null,
        stdout,
        stderr: stderr || "Audio duration verification timed out.",
      });
    }, input.timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({ code: 1, stdout, stderr: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({ code, stdout, stderr });
    });
  });
}
