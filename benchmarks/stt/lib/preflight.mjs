import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { delimiter, isAbsolute, join } from "node:path";

export async function buildPreflightReport(env = process.env) {
  const whisperModel = env.WALKTHROUGH_WHISPER_MODEL ?? env.WHISPER_CPP_MODEL;
  const [ffmpegAvailable, ffprobeAvailable, whisperBinaryAvailable, ollamaAvailable] =
    await Promise.all([
      executableAvailable(env.WALKTHROUGH_FFMPEG_BIN ?? env.FFMPEG_BIN ?? "ffmpeg", env.PATH),
      executableAvailable(env.WALKTHROUGH_FFPROBE_BIN ?? env.FFPROBE_BIN ?? "ffprobe", env.PATH),
      executableAvailable(
        env.WALKTHROUGH_WHISPER_BIN ?? env.WHISPER_CPP_BIN ?? "whisper-cli",
        env.PATH,
      ),
      executableAvailable("ollama", env.PATH),
    ]);
  const whisperModelReadable = whisperModel ? await readableFile(whisperModel) : false;

  return {
    schemaVersion: 1,
    cloud: {
      assemblyAiCredentialPresent: present(
        env.ASSEMBLYAI_API_KEY ?? env.WALKTHROUGH_ASSEMBLYAI_API_KEY,
      ),
      cloudAiEnabled:
        env.WALKTHROUGH_CLOUD_AI_ENABLED === "true" &&
        env.WALKTHROUGH_DISABLE_CLOUD_AI !== "true",
      cloudDisableFlagPresent: present(env.WALKTHROUGH_DISABLE_CLOUD_AI),
      cloudEnableFlagPresent: present(env.WALKTHROUGH_CLOUD_AI_ENABLED),
      deepgramCredentialPresent: present(
        env.DEEPGRAM_API_KEY ?? env.WALKTHROUGH_DEEPGRAM_API_KEY,
      ),
    },
    local: {
      ffmpegAvailable,
      ffprobeAvailable,
      ollamaAvailable,
      whisperBinaryAvailable,
      whisperModelConfigured: present(whisperModel),
      whisperModelReadable,
      whisperRunnable: whisperBinaryAvailable && whisperModelReadable,
    },
  };
}

async function executableAvailable(command, pathValue) {
  if (!present(command)) return false;
  if (command.includes("/") || command.includes("\\") || isAbsolute(command)) {
    return canAccess(command, constants.X_OK);
  }
  for (const directory of String(pathValue ?? "").split(delimiter).filter(Boolean)) {
    if (await canAccess(join(directory, command), constants.X_OK)) return true;
  }
  return false;
}

function readableFile(path) {
  return canAccess(path, constants.R_OK);
}

async function canAccess(path, mode) {
  try {
    await access(path, mode);
    return true;
  } catch {
    return false;
  }
}

function present(value) {
  return typeof value === "string" && value.trim().length > 0;
}
