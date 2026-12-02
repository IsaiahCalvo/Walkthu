import type { TranscriptCue } from "@walkthrough/shared";
import type {
  CloudTranscriptionOutput,
  CloudTranscriptionProviderInput,
} from "./cloud-transcription-providers";
import {
  billableResponseJsonRecord,
  fetchBillableProvider,
} from "./billable-provider-fetch";

export async function transcribeWithDeepgram(
  input: CloudTranscriptionProviderInput,
): Promise<CloudTranscriptionOutput> {
  const apiKey =
    input.env.DEEPGRAM_API_KEY ?? input.env.WALKTHROUGH_DEEPGRAM_API_KEY;
  if (!apiKey) return { ok: false, reason: "Cloud transcription is not configured." };
  const model = input.env.WALKTHROUGH_DEEPGRAM_MODEL ?? "nova-3";
  const diarize = input.env.WALKTHROUGH_DEEPGRAM_DIARIZE === "true";
  const timeoutMs = positiveInteger(
    input.env.WALKTHROUGH_DEEPGRAM_TIMEOUT_MS,
    2 * 60 * 1000,
  );
  const url = new URL("https://api.deepgram.com/v1/listen");
  url.searchParams.set("model", model);
  url.searchParams.set("smart_format", "true");
  url.searchParams.set("punctuate", "true");
  url.searchParams.set("utterances", "true");
  if (diarize) url.searchParams.set("diarize", "true");

  try {
    const response = await fetchBillableProvider({
      fetchImpl: input.fetchImpl,
      url: url.toString(),
      timeoutMs,
      init: {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey}`,
          "Content-Type": input.blob.type || "application/octet-stream",
        },
        body: input.blob,
      },
    });
    const raw = await billableResponseJsonRecord(response);
    if (!response.ok) {
      return { ok: false, reason: deepgramError(raw) ?? "Cloud transcription failed." };
    }
    const segments = extractDeepgramSegments(raw);
    const text =
      extractDeepgramTranscript(raw) ??
      (segments.length > 0 ? segments.map((segment) => segment.text).join(" ").trim() : null);
    if (!text) return { ok: false, reason: "Cloud transcription returned no text." };
    return {
      ok: true,
      text,
      provider: "cloud",
      providerName: "deepgram",
      model,
      ...(segments.length > 0 ? { segments } : {}),
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Cloud transcription failed.",
    };
  }
}

function extractDeepgramSegments(raw: Record<string, unknown>): TranscriptCue[] {
  const results = raw.results as Record<string, unknown> | undefined;
  const utterances = results?.utterances;
  if (!Array.isArray(utterances)) return [];
  const segments: TranscriptCue[] = [];
  for (const item of utterances) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const text = typeof record.transcript === "string" ? record.transcript.trim() : "";
    const start = typeof record.start === "number" ? record.start : Number.NaN;
    const end = typeof record.end === "number" ? record.end : Number.NaN;
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < 0) {
      continue;
    }
    const startMs = Math.round(start * 1000);
    const endMs = Math.max(startMs, Math.round(end * 1000));
    const speaker =
      typeof record.speaker === "number" && Number.isFinite(record.speaker)
        ? `Speaker ${record.speaker + 1}`
        : typeof record.speaker === "string" && record.speaker.trim()
          ? record.speaker.trim()
          : undefined;
    segments.push({
      startMs,
      endMs,
      text,
      ...(speaker ? { speaker } : {}),
    });
  }
  return segments;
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

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}
