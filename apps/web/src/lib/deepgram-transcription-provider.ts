import type { TranscriptCue } from "@walkthrough/shared";
import type {
  CloudTranscriptionOutput,
  CloudTranscriptionProviderInput,
} from "./cloud-transcription-providers";
import {
  billableResponseJsonRecord,
  fetchBillableProvider,
  thrownProviderFailure,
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
      return {
        ok: false,
        reason: deepgramError(raw) ?? "Cloud transcription failed.",
        failure: { statusCode: response.status },
      };
    }
    const segments = extractDeepgramSegments(raw, input.durationMs);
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
      failure: thrownProviderFailure(error),
    };
  }
}

type ParsedUtterance = {
  text: string;
  speaker?: string;
  startMs: number | null;
  endMs: number | null;
};

const DEFAULT_UNTIMED_UTTERANCE_MS = 3_000;

function extractDeepgramSegments(
  raw: Record<string, unknown>,
  durationMs?: number | null,
): TranscriptCue[] {
  const results = raw.results as Record<string, unknown> | undefined;
  const utterances = results?.utterances;
  if (!Array.isArray(utterances)) return [];

  const parsed: ParsedUtterance[] = [];
  let timedCount = 0;

  for (const item of utterances) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const text = typeof record.transcript === "string" ? record.transcript.trim() : "";
    if (!text) continue;

    const speaker =
      typeof record.speaker === "number" && Number.isFinite(record.speaker)
        ? `Speaker ${record.speaker + 1}`
        : typeof record.speaker === "string" && record.speaker.trim()
          ? record.speaker.trim()
          : undefined;

    const start = typeof record.start === "number" ? record.start : Number.NaN;
    const end = typeof record.end === "number" ? record.end : Number.NaN;
    const hasTiming =
      Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= 0;

    if (hasTiming) {
      const startMs = Math.round(start * 1000);
      const endMs = Math.max(startMs, Math.round(end * 1000));
      timedCount += 1;
      parsed.push({ text, speaker, startMs, endMs });
    } else {
      parsed.push({ text, speaker, startMs: null, endMs: null });
    }
  }

  // When no utterance carries valid timestamps, omit segments so the worker
  // falls back to evenly spread cues across the full transcript.
  if (timedCount === 0) return [];

  const totalDurationMs = resolveDurationMs(raw, durationMs);
  const segments: TranscriptCue[] = new Array(parsed.length);

  for (let i = 0; i < parsed.length; i += 1) {
    const entry = parsed[i];
    if (entry.startMs !== null && entry.endMs !== null) {
      segments[i] = {
        startMs: entry.startMs,
        endMs: entry.endMs,
        text: entry.text,
        ...(entry.speaker ? { speaker: entry.speaker } : {}),
      };
    }
  }

  // Keep untimed utterances with estimated times between their timed neighbours
  // so partial provider responses never drop transcript lines.
  let runStart = 0;
  while (runStart < parsed.length) {
    if (parsed[runStart].startMs !== null) {
      runStart += 1;
      continue;
    }
    let runEnd = runStart;
    while (runEnd + 1 < parsed.length && parsed[runEnd + 1].startMs === null) {
      runEnd += 1;
    }

    const prev = runStart > 0 ? segments[runStart - 1] : undefined;
    const next = runEnd + 1 < parsed.length ? segments[runEnd + 1] : undefined;
    const count = runEnd - runStart + 1;

    // Cues are ordered by start time. When the timed neighbours overlap
    // (two speakers talking at once), starting the run at prev.endMs would put
    // it after next, so start it inside (prev.startMs, next.startMs) instead.
    let windowStart = prev ? prev.endMs : 0;
    if (prev && next && windowStart >= next.startMs && next.startMs > prev.startMs) {
      windowStart = prev.startMs + Math.max(1, Math.floor((next.startMs - prev.startMs) / 2));
    }
    const windowEnd = next
      ? Math.max(windowStart, next.startMs)
      : totalDurationMs !== null && totalDurationMs > windowStart
        ? totalDurationMs
        : windowStart + count * DEFAULT_UNTIMED_UTTERANCE_MS;

    const estimated = distributeUntimedSpan(
      parsed.slice(runStart, runEnd + 1),
      windowStart,
      windowEnd,
    );
    for (let offset = 0; offset < estimated.length; offset += 1) {
      const entry = parsed[runStart + offset];
      const span = estimated[offset];
      segments[runStart + offset] = {
        startMs: span.startMs,
        endMs: span.endMs,
        text: entry.text,
        ...(entry.speaker ? { speaker: entry.speaker } : {}),
      };
    }

    runStart = runEnd + 1;
  }

  return segments;
}

function resolveDurationMs(
  raw: Record<string, unknown>,
  durationMs: number | null | undefined,
): number | null {
  const inputMs = Number(durationMs);
  if (Number.isFinite(inputMs) && inputMs > 0) return Math.round(inputMs);
  const metadata = raw.metadata as Record<string, unknown> | undefined;
  const metaSeconds = Number(metadata?.duration);
  if (Number.isFinite(metaSeconds) && metaSeconds > 0) {
    return Math.round(metaSeconds * 1000);
  }
  return null;
}

function distributeUntimedSpan(
  entries: ParsedUtterance[],
  windowStart: number,
  windowEnd: number,
): Array<{ startMs: number; endMs: number }> {
  const span = Math.max(0, windowEnd - windowStart);
  const weights = entries.map((entry) =>
    Math.max(1, entry.text.split(/\s+/).filter(Boolean).length),
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = windowStart;
  return weights.map((weight, index) => {
    const isLast = index === weights.length - 1;
    const startMs = cursor;
    const endMs = isLast
      ? windowEnd
      : Math.min(windowEnd, startMs + Math.round((weight / totalWeight) * span));
    cursor = endMs;
    return { startMs, endMs: Math.max(startMs, endMs) };
  });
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
