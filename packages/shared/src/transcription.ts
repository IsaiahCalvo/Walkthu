import { splitSentences } from "./sentences";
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

// Sounds, not words. "AH-2" (an air handler) and "uh-huh" are not one.
const FILLER_SOUND_RE = /\b(?:[Uu]m+|[Uu]h+|[Ee]rm|[Aa]h)\b(?!-)[,\s]*/g;
// "Like," and "You know," as a run-up to a sentence, marked by its comma.
// Anywhere else they are what was said: "looks like the frame is loose",
// "a kind of drop tile" (#796).
const FILLER_START_RE = /^(?:(?:like|you know),\s+)+/i;

export function cleanTranscriptText(text: string): string {
  return splitSentences(text)
    .map((sentence) =>
      sentence.replace(FILLER_SOUND_RE, "").replace(FILLER_START_RE, "").replace(/, you know,/gi, ","),
    )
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
