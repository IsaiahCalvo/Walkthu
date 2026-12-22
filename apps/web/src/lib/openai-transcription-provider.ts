import { holdAiCredit, type AiCreditHolder } from "./ai-credit";
import type {
  CloudTranscriptionOutput,
  CloudTranscriptionProviderInput,
} from "./cloud-transcription-providers";
import {
  billableResponseJsonRecord,
  fetchBillableProvider,
  thrownProviderFailure,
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

// gpt-transcribe gives the best words but no times. A second pass on the
// diarize model gives when each line was said, and by whom; plain code then
// lays gpt-transcribe's words onto those times (alignWordsToTimes).
// Off unless WALKTHROUGH_OPENAI_TIMING_MODEL is "on" (or names a model): on
// the bench walk (Dec 1, 2026) it put 19-21 of 21 lines at the right Node,
// against 16-17 for the even spread, but costs about $0.017 a minute (gpt-
// transcribe alone is $0.0045) and took about 80 s for 3.4 minutes of audio.
// whisper-1 was tried as a cheaper timing pass and scored 5 of 21.
// The diarize model shuts down Feb 26, 2027: point the setting at its
// replacement then.
export const DEFAULT_OPENAI_TIMING_MODEL = "gpt-4o-transcribe-diarize";
// Billed by tokens (audio in $6, text out $10 per million); hold $0.02 a minute.
const TIMING_PER_MINUTE = 0.02;
// The diarize model works at about half real speed (a 21-minute meeting took
// over 10 minutes, Dec 1 2026), and the transcription runs inside one server
// request. So it only runs on recordings up to 5 minutes, and the words never
// wait on it more than 2.5 minutes; past either, lines get the even spread.
const TIMING_MAX_SECONDS = 5 * 60;
const TIMING_TIMEOUT_MS = 150_000;
const TIMING_TOKEN_PRICES = { audioIn: 6, textIn: 2.5, out: 10 };

// Whisper reads at most 224 tokens of prompt; keep the word list well under.
const MAX_HINT_PROMPT_CHARS = 700;

export type TimedTranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
  speaker?: string;
};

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
  const timingModel = seconds <= TIMING_MAX_SECONDS ? timingModelFor(input.env, model) : null;
  const timingPerMinute = timingModel ? TIMING_PER_MINUTE : 0;

  const settle = await (input.holdCredit ?? holdAiCredit)({
    provider: "openai",
    micros: microsFor(holdSeconds, perMinute) + microsFor(holdSeconds, timingPerMinute),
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

  const sendTiming = (timing: string) => {
    const form = new FormData();
    form.append("file", input.blob, fileNameFor(input.blob.type));
    form.append("model", timing);
    form.append("response_format", "diarized_json");
    form.append("chunking_strategy", "auto");
    return fetchBillableProvider({
      fetchImpl: input.fetchImpl,
      url: "https://api.openai.com/v1/audio/transcriptions",
      timeoutMs: positiveInteger(input.env.WALKTHROUGH_OPENAI_TIMING_TIMEOUT_MS, TIMING_TIMEOUT_MS),
      init: {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      },
    });
  };
  // Runs beside the words call. Any failure just means no line times.
  let timingSpent = 0;
  const timingRun: Promise<TimedTranscriptSegment[]> = timingModel
    ? (async () => {
        try {
          const response = await sendTiming(timingModel);
          const raw = await billableResponseJsonRecord(response);
          timingSpent = tokenMicros(raw.usage) ?? microsFor(seconds, timingPerMinute);
          return response.ok ? timedSegments(raw) : [];
        } catch {
          // A timed-out call may still be billed; settle as if it was.
          timingSpent = microsFor(seconds, timingPerMinute);
          return [];
        }
      })()
    : Promise.resolve([]);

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
        failure: { statusCode: response.status },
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
    let segments = timedSegments(raw);
    if (segments.length === 0 && timingModel) {
      segments = alignWordsToTimes(text, await timingRun);
    }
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
      failure: thrownProviderFailure(error),
    };
  } finally {
    await timingRun;
    await settle(spent + timingSpent);
  }
}

function timingModelFor(env: Record<string, string | undefined>, model: string): string | null {
  if (TIMED_MODELS.has(model) || env.WALKTHROUGH_OPENAI_LINE_TIMES === "off") return null;
  const raw = env.WALKTHROUGH_OPENAI_TIMING_MODEL?.trim();
  if (!raw || raw === "off") return null;
  return raw === "on" ? DEFAULT_OPENAI_TIMING_MODEL : raw;
}

/** Cost of a token-billed answer, in micros; null when it reports no tokens. */
function tokenMicros(usage: unknown): number | null {
  const record = usage as Record<string, unknown> | undefined;
  if (record?.type !== "tokens") return null;
  const details = record.input_token_details as Record<string, unknown> | undefined;
  const audioIn = Number(details?.audio_tokens ?? record.input_tokens) || 0;
  const textIn = Number(details?.text_tokens) || 0;
  const out = Number(record.output_tokens) || 0;
  const p = TIMING_TOKEN_PRICES;
  return Math.ceil(audioIn * p.audioIn + textIn * p.textIn + out * p.out);
}

const wordKey = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Lays one transcript's words onto another's line times. `text` has the
 * better words (gpt-transcribe); `timed` has the times (the diarize model).
 * Lines the two word lists up the way a diff does (fewest changes), so a run
 * of words one model heard and the other dropped can't knock it out of step;
 * each word takes the line of the timed word it lines up with.
 * Then neighbouring lines from the same speaker less than 1.5 s apart join,
 * up to 12 s a line, and a line still over 15 s splits at sentence ends, so a
 * one-person walk doesn't come out as a few minute-long lines.
 */
export function alignWordsToTimes(text: string, timed: TimedTranscriptSegment[]): TimedTranscriptSegment[] {
  const lines = [...timed].sort((a, b) => a.startMs - b.startMs);
  if (lines.length === 0) return [];
  const timedWords: Array<{ key: string; line: number }> = [];
  lines.forEach((line, index) => {
    for (const word of line.text.split(/\s+/)) {
      const key = wordKey(word);
      if (key) timedWords.push({ key, line: index });
    }
  });
  if (timedWords.length === 0) return [];

  const words = text.split(/\s+/).filter(Boolean);
  const lineOf = matchWordLines(words.map(wordKey), timedWords);
  const groups: Array<{ line: number; words: string[] }> = [];
  words.forEach((word, i) => {
    let line = lineOf[i];
    // Never step back a line.
    const last = groups[groups.length - 1];
    if (last && line < last.line) line = last.line;
    if (last && last.line === line) last.words.push(word);
    else groups.push({ line, words: [word] });
  });
  const placed = groups.map((group) => ({
    startMs: lines[group.line].startMs,
    endMs: lines[group.line].endMs,
    text: group.words.join(" "),
    ...(lines[group.line].speaker ? { speaker: lines[group.line].speaker } : {}),
  }));
  return mergeLines(placed).flatMap(splitLongLine);
}

/**
 * For each word key, the line of the timed word it lines up with (an edit-
 * distance alignment). Words with no partner take the line of the last one
 * that had a partner. Very long pairs (over 40 million cells) fall back to
 * spreading the words in proportion, to keep memory small.
 */
function matchWordLines(keys: string[], timed: Array<{ key: string; line: number }>): number[] {
  const n = keys.length;
  const m = timed.length;
  if (n * m > 40_000_000) {
    return keys.map((_, i) => timed[Math.min(m - 1, Math.floor((i * m) / n))].line);
  }
  const back = new Uint8Array((n + 1) * (m + 1)); // 0 pair, 1 skip a word, 2 skip a timed word
  let prev = new Uint32Array(m + 1).map((_, j) => j);
  for (let j = 1; j <= m; j++) back[j] = 2;
  for (let i = 1; i <= n; i++) {
    const cur = new Uint32Array(m + 1);
    cur[0] = i;
    back[i * (m + 1)] = 1;
    for (let j = 1; j <= m; j++) {
      const pair = prev[j - 1] + (keys[i - 1] && keys[i - 1] === timed[j - 1].key ? 0 : 1);
      const skipWord = prev[j] + 1;
      const skipTimed = cur[j - 1] + 1;
      if (pair <= skipWord && pair <= skipTimed) cur[j] = pair;
      else if (skipWord <= skipTimed) {
        cur[j] = skipWord;
        back[i * (m + 1) + j] = 1;
      } else {
        cur[j] = skipTimed;
        back[i * (m + 1) + j] = 2;
      }
    }
    prev = cur;
  }
  const out = new Array<number>(n).fill(-1);
  for (let i = n, j = m; i > 0; ) {
    const step = j > 0 ? back[i * (m + 1) + j] : 1;
    if (step === 0) {
      out[i - 1] = timed[j - 1].line;
      i--;
      j--;
    } else if (step === 1) i--;
    else j--;
  }
  let line = timed[0].line;
  for (let i = 0; i < n; i++) {
    if (out[i] < 0) out[i] = line;
    else line = out[i];
  }
  return out;
}

const JOIN_GAP_MS = 1500;
const JOIN_MAX_MS = 12_000;
const SPLIT_OVER_MS = 15_000;
const SENTENCE_END_RE = /[.?!]["')\]\u201d\u2019]*$/;
const MIN_MID_SENTENCE_SPLIT_WORDS = 6;

function mergeLines(timed: TimedTranscriptSegment[]): TimedTranscriptSegment[] {
  const out: TimedTranscriptSegment[] = [];
  for (const line of timed) {
    const last = out[out.length - 1];
    if (
      last &&
      last.speaker === line.speaker &&
      line.startMs - last.endMs < JOIN_GAP_MS &&
      Math.max(last.endMs, line.endMs) - last.startMs <= JOIN_MAX_MS
    ) {
      last.endMs = Math.max(last.endMs, line.endMs);
      last.text = `${last.text} ${line.text}`;
    } else {
      out.push({ ...line });
    }
  }
  return out;
}

/**
 * Splits a line over 15 s at sentence ends into parts of about 12 s, sharing
 * its time out by word count. A single sentence still over 15 s divides evenly
 * across whole words so one long sentence can't leave a minute-long cue, and
 * individual tokens (such as decimals like "Door 4.2") are never broken apart.
 */
function splitLongLine(line: TimedTranscriptSegment): TimedTranscriptSegment[] {
  const span = line.endMs - line.startMs;
  if (span <= SPLIT_OVER_MS) return [line];
  const tokens = line.text.trim().split(/\s+/).filter(Boolean);
  const total = tokens.length;
  if (total < 2) return [line];

  const sentences: string[][] = [];
  let current: string[] = [];
  for (const token of tokens) {
    current.push(token);
    if (SENTENCE_END_RE.test(token)) {
      sentences.push(current);
      current = [];
    }
  }
  if (current.length > 0) sentences.push(current);

  const target = Math.max(1, Math.round((total * JOIN_MAX_MS) / span));
  const parts: string[][] = [];
  for (const words of sentences) {
    const sentenceSpan = (span * words.length) / total;
    if (sentenceSpan > SPLIT_OVER_MS && words.length >= MIN_MID_SENTENCE_SPLIT_WORDS) {
      const chunkCount = Math.ceil(words.length / target);
      for (let i = 0; i < chunkCount; i++) {
        const start = Math.floor((i * words.length) / chunkCount);
        const end = Math.floor(((i + 1) * words.length) / chunkCount);
        if (end > start) parts.push(words.slice(start, end));
      }
      continue;
    }
    const last = parts[parts.length - 1];
    if (last && last.length + words.length <= target) last.push(...words);
    else parts.push([...words]);
  }
  if (parts.length < 2) return [line];

  let before = 0;
  return parts.map((words) => {
    const startMs = line.startMs + Math.round((span * before) / total);
    before += words.length;
    const endMs = line.startMs + Math.round((span * before) / total);
    return { ...line, startMs, endMs, text: words.join(" ") };
  });
}

/** Line times from a verbose_json or diarized_json answer, in milliseconds. */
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
    const speaker = typeof record.speaker === "string" && record.speaker ? record.speaker : undefined;
    out.push({
      startMs: Math.round(start * 1000),
      endMs: Math.round(end * 1000),
      text,
      ...(speaker ? { speaker } : {}),
    });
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
