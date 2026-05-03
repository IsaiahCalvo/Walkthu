import { transcribeAudioBlobWithLocalWhisper } from "./local-transcription";

export type TranscriptionMode = "auto" | "offline" | "cloud";
export type TranscriptionProvider = "offline" | "cloud";

export type AudioTranscriptionOutput =
  | { ok: true; text: string; provider: TranscriptionProvider; model: string }
  | { ok: false; reason: string };

export async function transcribeAudioBlob(input: {
  recordingId: string;
  storagePath: string;
  blob: Blob;
  mode: TranscriptionMode;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AudioTranscriptionOutput> {
  const env = input.env ?? process.env;

  if (input.mode === "offline" || input.mode === "auto") {
    const offline = await transcribeAudioBlobWithLocalWhisper({
      recordingId: input.recordingId,
      storagePath: input.storagePath,
      blob: input.blob,
    });
    if (offline.ok) {
      return {
        ok: true,
        text: offline.text,
        provider: "offline",
        model: env.WALKTHROUGH_WHISPER_MODEL ?? env.WHISPER_CPP_MODEL ?? "whisper.cpp",
      };
    }
    if (input.mode === "offline") return offline;
  }

  if (input.mode === "cloud" || input.mode === "auto") {
    const cloud = await transcribeWithOpenAi({
      blob: input.blob,
      env,
      fetchImpl: input.fetchImpl ?? fetch,
    });
    if (cloud.ok) return cloud;
    if (input.mode === "cloud") return cloud;
  }

  return {
    ok: false,
    reason:
      "No transcription engine is available. Install the Offline Transcription Pack or configure cloud transcription.",
  };
}

async function transcribeWithOpenAi(input: {
  blob: Blob;
  env: Record<string, string | undefined>;
  fetchImpl: typeof fetch;
}): Promise<AudioTranscriptionOutput> {
  const apiKey = input.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, reason: "Cloud transcription is not configured." };
  const model = input.env.WALKTHROUGH_CLOUD_TRANSCRIBE_MODEL ?? "gpt-4o-transcribe";
  const form = new FormData();
  form.append("model", model);
  form.append("response_format", "text");
  form.append("file", input.blob, "walkthrough.webm");

  try {
    const response = await input.fetchImpl("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    const text = (await response.text()).trim();
    if (!response.ok) return { ok: false, reason: text || "Cloud transcription failed." };
    if (!text) return { ok: false, reason: "Cloud transcription returned no text." };
    return { ok: true, text, provider: "cloud", model };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Cloud transcription failed.",
    };
  }
}
