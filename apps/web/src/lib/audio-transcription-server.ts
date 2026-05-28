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
    const cloud = await transcribeWithDeepgram({
      blob: input.blob,
      env,
      fetchImpl: input.fetchImpl ?? fetch,
    });
    if (cloud.ok) return cloud;

    const openAi = await transcribeWithOpenAi({
      blob: input.blob,
      env,
      fetchImpl: input.fetchImpl ?? fetch,
    });
    if (openAi.ok) return openAi;
    if (input.mode === "cloud") return cloud.reason === "Cloud transcription is not configured." ? openAi : cloud;
  }

  return {
    ok: false,
    reason:
      "No transcription engine is available. Install the Offline Transcription Pack or configure cloud transcription.",
  };
}

async function transcribeWithDeepgram(input: {
  blob: Blob;
  env: Record<string, string | undefined>;
  fetchImpl: typeof fetch;
}): Promise<AudioTranscriptionOutput> {
  const apiKey = input.env.DEEPGRAM_API_KEY ?? input.env.WALKTHROUGH_DEEPGRAM_API_KEY;
  if (!apiKey) return { ok: false, reason: "Cloud transcription is not configured." };
  const model = input.env.WALKTHROUGH_DEEPGRAM_MODEL ?? "nova-3";
  const diarize = input.env.WALKTHROUGH_DEEPGRAM_DIARIZE === "true";
  const url = new URL("https://api.deepgram.com/v1/listen");
  url.searchParams.set("model", model);
  url.searchParams.set("smart_format", "true");
  url.searchParams.set("punctuate", "true");
  url.searchParams.set("utterances", "true");
  if (diarize) url.searchParams.set("diarize", "true");

  try {
    const response = await input.fetchImpl(url.toString(), {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": input.blob.type || "application/octet-stream",
      },
      body: input.blob,
    });
    const raw = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      return { ok: false, reason: deepgramError(raw) ?? "Cloud transcription failed." };
    }
    const text = extractDeepgramTranscript(raw);
    if (!text) return { ok: false, reason: "Cloud transcription returned no text." };
    return { ok: true, text, provider: "cloud", model };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Cloud transcription failed.",
    };
  }
}

function extractDeepgramTranscript(raw: Record<string, unknown>): string | null {
  const results = raw.results as Record<string, unknown> | undefined;
  const channels = results?.channels;
  if (!Array.isArray(channels)) return null;
  const transcriptParts: string[] = [];
  for (const channel of channels) {
    const alternatives = (channel as Record<string, unknown>).alternatives;
    if (!Array.isArray(alternatives)) continue;
    const transcript = (alternatives[0] as Record<string, unknown> | undefined)?.transcript;
    if (typeof transcript === "string" && transcript.trim()) {
      transcriptParts.push(transcript.trim());
    }
  }
  return transcriptParts.join("\n").trim() || null;
}

function deepgramError(raw: Record<string, unknown>): string | null {
  return typeof raw.err_msg === "string"
    ? raw.err_msg
    : typeof raw.message === "string"
      ? raw.message
      : null;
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
