import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { localTranscriptionConfigured } from "./transcription-ready";

const MISSING_PACK_REASON =
  "Offline transcription isn’t set up here. Your recording is saved.";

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

type Env = Record<string, string | undefined>;

export type LocalTranscriptionResult =
  | { ok: true; text: string }
  | { ok: false; reason: string };

export type TranscribeAudioFileInput = {
  audioPath: string;
  outputBasePath: string;
  env?: Env;
  spawnProcess?: (input: SpawnProcessInput) => Promise<SpawnProcessOutput>;
};

export type TranscribeAudioBlobInput = {
  recordingId: string;
  storagePath: string;
  blob: Blob;
};

export async function transcribeAudioBlobWithLocalWhisper(
  input: TranscribeAudioBlobInput,
): Promise<LocalTranscriptionResult> {
  // Checked before the temporary file: Cloudflare has none to give, and the
  // crash hid why the cloud engine had failed.
  if (!localTranscriptionConfigured(process.env)) return { ok: false, reason: MISSING_PACK_REASON };
  const tempDir = await mkdtemp(
    join(/* turbopackIgnore: true */ tmpdir(), "walkthrough-transcription-"),
  );
  const extension = extname(input.storagePath) || ".webm";
  const audioPath = join(
    /* turbopackIgnore: true */ tempDir,
    `${input.recordingId}${extension}`,
  );
  const outputBasePath = join(
    /* turbopackIgnore: true */ tempDir,
    input.recordingId,
  );

  try {
    await writeFile(
      /* turbopackIgnore: true */ audioPath,
      Buffer.from(await input.blob.arrayBuffer()),
    );
    return transcribeAudioFileWithLocalWhisper({ audioPath, outputBasePath });
  } finally {
    await rm(/* turbopackIgnore: true */ tempDir, {
      recursive: true,
      force: true,
    });
  }
}

export async function transcribeAudioFileWithLocalWhisper(
  input: TranscribeAudioFileInput,
): Promise<LocalTranscriptionResult> {
  const env = input.env ?? process.env;
  const command = env.WALKTHROUGH_WHISPER_BIN ?? env.WHISPER_CPP_BIN;
  const modelPath = env.WALKTHROUGH_WHISPER_MODEL ?? env.WHISPER_CPP_MODEL;

  if (!command || !modelPath) {
    return { ok: false, reason: MISSING_PACK_REASON };
  }

  const run = input.spawnProcess ?? spawnProcess;
  const normalized = await normalizeAudioForTranscription({
    audioPath: input.audioPath,
    outputBasePath: input.outputBasePath,
    env,
    spawnProcess: run,
  });
  const audioPath = normalized.ok ? normalized.audioPath : input.audioPath;

  const args = buildWhisperArgs({
    audioPath,
    modelPath,
    outputBasePath: input.outputBasePath,
    device: env.WALKTHROUGH_WHISPER_DEVICE ?? env.WHISPER_CPP_DEVICE,
    template: env.WALKTHROUGH_WHISPER_ARGS,
  });
  const result = await run({
    command,
    args,
    timeoutMs: Number(env.WALKTHROUGH_WHISPER_TIMEOUT_MS ?? 30 * 60 * 1000),
  });

  if (result.code !== 0) {
    const reason = result.stderr.trim() || result.stdout.trim() || "Local transcription failed.";
    return { ok: false, reason };
  }

  const fileText = await readTranscriptOutput(`${input.outputBasePath}.txt`);
  const text = (fileText ?? result.stdout).trim();
  if (!text) {
    return { ok: false, reason: "Local transcription finished but returned no text." };
  }

  return { ok: true, text };
}

async function normalizeAudioForTranscription(input: {
  audioPath: string;
  outputBasePath: string;
  env: Env;
  spawnProcess: (input: SpawnProcessInput) => Promise<SpawnProcessOutput>;
}): Promise<{ ok: true; audioPath: string } | { ok: false }> {
  const command = input.env.WALKTHROUGH_FFMPEG_BIN ?? input.env.FFMPEG_BIN;
  if (!command) return { ok: false };

  const normalizedPath = join(
    /* turbopackIgnore: true */ dirname(input.outputBasePath),
    `${input.outputBasePath.split(/[\\/]/).pop() ?? "recording"}-normalized.wav`,
  );
  const result = await input.spawnProcess({
    command,
    args: [
      "-y",
      "-i",
      input.audioPath,
      "-ac",
      "1",
      "-ar",
      "16000",
      "-vn",
      normalizedPath,
    ],
    timeoutMs: Number(input.env.WALKTHROUGH_FFMPEG_TIMEOUT_MS ?? 10 * 60 * 1000),
  });

  return result.code === 0 ? { ok: true, audioPath: normalizedPath } : { ok: false };
}

function buildWhisperArgs(input: {
  audioPath: string;
  modelPath: string;
  outputBasePath: string;
  device?: string;
  template?: string;
}): string[] {
  if (input.template) {
    return input.template
      .split(" ")
      .filter(Boolean)
      .map((part) =>
        part
          .replaceAll("{audio}", input.audioPath)
          .replaceAll("{model}", input.modelPath)
          .replaceAll("{output}", input.outputBasePath),
      );
  }

  const args = [
    "-m",
    input.modelPath,
    "-f",
    input.audioPath,
    "-otxt",
    "-of",
    input.outputBasePath,
    "-nt",
  ];
  const device = input.device?.trim();
  return device ? [...args, "--device", device] : args;
}

async function readTranscriptOutput(path: string): Promise<string | null> {
  if (!existsSync(/* turbopackIgnore: true */ path)) return null;
  return readFile(/* turbopackIgnore: true */ path, "utf8");
}

function spawnProcess(input: SpawnProcessInput): Promise<SpawnProcessOutput> {
  return new Promise((resolve) => {
    const child = spawn(input.command, input.args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill();
      resolve({
        code: 124,
        stdout,
        stderr: stderr || "Local transcription timed out.",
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
