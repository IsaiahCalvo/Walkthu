import { holdAiCredit, type AiCreditHolder } from "./ai-credit";
import type {
  CloudTranscriptionOutput,
  CloudTranscriptionProviderInput,
} from "./cloud-transcription-providers";
import {
  billableResponseJsonRecord,
  fetchBillableProvider,
} from "./billable-provider-fetch";

// OpenAI takes at most 25 MB in one transcription request. A longer walk
// (about 50 minutes of phone audio) needs cutting first (KAL-386), so it
// goes to the next engine instead.
export const OPENAI_TRANSCRIPTION_MAX_BYTES = 25 * 1024 * 1024;

// USD per minute of audio, from OpenAI's price list (checked 2026-12-01).
// gpt-transcribe is the current model; the others shut down Feb 26, 2027.
const PRICE_PER_MINUTE: Record<string, number> = {
  "gpt-transcribe": 0.0045,
  "gpt-4o-mini-transcribe": 0.003,
  "gpt-4o-transcribe": 0.006,
  "whisper-1": 0.006,
};

export const DEFAULT_OPENAI_TRANSCRIBE_MODEL = "gpt-transcribe";

// Models that answer with line times (verbose_json + segment timestamps).
// gpt-transcribe and the 4o models answer json or text only (checked live
// Dec 1, 2026), so their lines are spread evenly instead.
const TIMED_MODELS = new Set(["whisper-1"]);

// Whisper reads at most 224 tokens of prompt; keep the word list well under.
const MAX_HINT_PROMPT_CHARS = 700;

export type TimedTranscriptSegment = { startMs: number; endMs: number; text: string };

export function hasOpenAiTranscriptionKey(
  env: Record<string, string | undefined>,
): boolean {
  return Boolean(env.OPENAI_API_KEY) && env.WALKTHROUGH_OPENAI_TRANSCRIPTION !== "off";
}

export async function transcribeWithOpenAi(
  input: CloudTranscriptionProviderInput & { holdCredit?: AiCreditHolder },
): Promise<CloudTranscriptionOutput> {
  const apiKey = input.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, reason: "Cloud transcription is not configured." };
  if (input.blob.size > OPENAI_TRANSCRIPTION_MAX_BYTES) {
    return { ok: false, reason: "Recording is too large for OpenAI transcription." };
  }
  const model = input.env.WALKTHROUGH_OPENAI_TRANSCRIBE_MODEL ?? DEFAULT_OPENAI_TRANSCRIBE_MODEL;
  const perMinute = PRICE_PER_MINUTE[model] ?? 0.006;
  // The stated length is what the call should cost. The hold also covers
  // the longest audio the file could hold (12 kbps, lower than any phone or
  // browser recorder uses), since the length can't always be checked on the
  // server and OpenAI bills what it hears.
  const statedSeconds = input.durationMs && input.durationMs > 0 ? input.durationMs / 1000 : 0;
  const seconds = statedSeconds || input.blob.size / 4000;
  const holdSeconds = Math.max(seconds, input.blob.size / 1500);
  const costMicros = microsFor(seconds, perMinute);

  const settle = await (input.holdCredit ?? holdAiCredit)({
    provider: "openai",
    micros: microsFor(holdSeconds, perMinute),
  });
  if (!settle) {
    return { ok: false, reason: "This month's AI allowance is used up." };
  }

  const prompt = hintPrompt(input.hints);
  const wantTimes = TIMED_MODELS.has(model) && input.env.WALKTHROUGH_OPENAI_LINE_TIMES !== "off";
  const send = (timed: boolean) => {
    const form = new FormData();
    form.append("file", input.blob, fileNameFor(input.blob.type));
    form.append("model", model);
    if (timed) {
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");
    } else {
      form.append("response_format", "json");
    }
    if (prompt) form.append("prompt", prompt);
    return fetchBillableProvider({
      fetchImpl: input.fetchImpl,
      url: "https://api.openai.com/v1/audio/transcriptions",
      timeoutMs: positiveInteger(input.env.WALKTHROUGH_OPENAI_TIMEOUT_MS, 5 * 60 * 1000),
      init: {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      },
    });
  };

  let spent = 0;
  try {
    let response = await send(wantTimes);
    let raw = await billableResponseJsonRecord(response);
    // A model that turns down line times (400 naming the format) is asked
    // again for plain text; its lines then get even times as before.
    if (!response.ok && wantTimes && response.status === 400 && refusesTimedFormat(raw)) {
      response = await send(false);
      raw = await billableResponseJsonRecord(response);
    }
    if (!response.ok) {
      const error = raw.error as Record<string, unknown> | undefined;
      return {
        ok: false,
        reason: typeof error?.message === "string" ? error.message : "Cloud transcription failed.",
      };
    }
    // OpenAI reports the length it billed for some models; trust it over ours.
    const usage = raw.usage as Record<string, unknown> | undefined;
    const billedSeconds = usage?.type === "duration" ? Number(usage.seconds) : NaN;
    spent = Number.isFinite(billedSeconds) && billedSeconds > 0
      ? microsFor(billedSeconds, perMinute)
      : costMicros;
    const text = typeof raw.text === "string" ? raw.text.trim() : "";
    if (!text) return { ok: false, reason: "Cloud transcription returned no text." };
    const segments = timedSegments(raw);
    return {
      ok: true,
      text,
      ...(segments.length > 0 ? { segments } : {}),
      provider: "cloud",
      providerName: "openai",
      model,
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Cloud transcription failed.",
    };
  } finally {
    await settle(spent);
  }
}

/** Line times from a verbose_json answer, in milliseconds. */
export function timedSegments(raw: Record<string, unknown>): TimedTranscriptSegment[] {
  const list = raw.segments;
  if (!Array.isArray(list)) return [];
  const out: TimedTranscriptSegment[] = [];
  for (const item of list) {
    const record = item as Record<string, unknown>;
    const start = Number(record.start);
    const end = Number(record.end);
    const text = typeof record.text === "string" ? record.text.trim() : "";
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
    out.push({ startMs: Math.round(start * 1000), endMs: Math.round(end * 1000), text });
  }
  return out;
}

/** Words the walk is likely to hold (Node titles, Categories), as a prompt. */
export function hintPrompt(hints: readonly string[] | undefined): string | null {
  if (!hints || hints.length === 0) return null;
  const seen = new Set<string>();
  const words: string[] = [];
  let length = 0;
  for (const hint of hints) {
    const word = hint.replace(/\s+/g, " ").trim();
    const key = word.toLowerCase();
    if (!word || word.length > 60 || seen.has(key)) continue;
    if (length + word.length + 2 > MAX_HINT_PROMPT_CHARS) break;
    seen.add(key);
    words.push(word);
    length += word.length + 2;
  }
  if (words.length === 0) return null;
  return `A site walk. Names that may come up: ${words.join(", ")}.`;
}

function refusesTimedFormat(raw: Record<string, unknown>): boolean {
  const error = raw.error as Record<string, unknown> | undefined;
  const text = `${error?.param ?? ""} ${error?.message ?? ""}`.toLowerCase();
  return text.includes("response_format") || text.includes("timestamp");
}

function microsFor(seconds: number, perMinute: number): number {
  return Math.ceil((seconds / 60) * perMinute * 1_000_000);
}

function fileNameFor(mime: string): string {
  const type = mime.split(";")[0].trim().toLowerCase();
  if (type === "audio/mp4" || type === "audio/x-m4a" || type === "audio/m4a") return "walk.m4a";
  if (type === "audio/mpeg") return "walk.mp3";
  if (type === "audio/wav" || type === "audio/x-wav") return "walk.wav";
  if (type === "audio/ogg") return "walk.ogg";
  return "walk.webm";
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}
