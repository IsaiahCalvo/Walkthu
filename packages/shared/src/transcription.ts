import { writeSpokenIds } from "./spoken-ids";

export type AudioTranscriptionStatus =
  | "not_started"
  | "transcribing"
  | "cleaning"
  | "done"
  | "failed";

export type DeriveAudioTranscriptionStatusInput = {
  hasRecording: boolean;
  hasActiveRecording: boolean;
  hasCleanedTranscript: boolean;
};

const FILLER_WORD_RE = /\b(um+|uh+|erm|ah|like|you know|kind of|sort of)\b[,\s]*/gi;

export function cleanTranscriptText(text: string): string {
  return splitSentences(text)
    .map((sentence) => sentence.replace(FILLER_WORD_RE, ""))
    .map(removeSimpleRepeatedStarts)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    // A tag heard as words is written as a tag (#889): "CAM two dash
    // fourteen" -> "CAM-2-14". The Original transcript stays as heard.
    .map(writeSpokenIds)
    .map(capitalizeFirst)
    .join(" ");
}

export function extractActionItemTitles(text: string): string[] {
  const triggers = [
    "follow up",
    "send",
    "schedule",
    "replace",
    "repair",
    "check",
    "confirm",
    "call",
    "email",
    "order",
    "fix",
  ];

  const seen = new Set<string>();
  const titles: string[] = [];
  for (const sentence of splitSentences(text)) {
    const trimmed = sentence.replace(/[.!?]+$/g, "").trim();
    const lower = trimmed.toLowerCase();
    if (!triggers.some((trigger) => lower.startsWith(trigger))) continue;
    const title = capitalizeFirst(trimmed);
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    titles.push(title);
  }
  return titles;
}

export function deriveAudioTranscriptionStatus(
  input: DeriveAudioTranscriptionStatusInput,
): AudioTranscriptionStatus {
  if (!input.hasRecording || input.hasActiveRecording) return "not_started";
  return input.hasCleanedTranscript ? "done" : "not_started";
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function removeSimpleRepeatedStarts(sentence: string): string {
  const match = sentence.match(/^(.{3,40}?\b),?\s+\1\b/i);
  if (!match) return sentence;
  return sentence.slice(match[1].length).replace(/^,?\s*/, "");
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}
