import { splitSentences } from "./sentences";

export type TranscriptCue = {
  startMs: number;
  endMs: number;
  text: string;
  speaker?: string;
};

export function textFromTranscriptCues(cues: TranscriptCue[]): string {
  return cues
    .map((cue) => cue.text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

export function buildEvenTranscriptCues(input: {
  text: string;
  durationMs: number | null | undefined;
}): TranscriptCue[] {
  const sentences = splitSentences(input.text);
  if (sentences.length === 0) return [];

  const durationMs = Math.max(
    1000,
    Number.isFinite(Number(input.durationMs)) ? Number(input.durationMs) : sentences.length * 3000,
  );
  const totalWeight = sentences.reduce((sum, sentence) => sum + cueWeight(sentence), 0);
  let cursor = 0;

  return sentences.map((sentence, index) => {
    const isLast = index === sentences.length - 1;
    const sliceMs = isLast
      ? durationMs - cursor
      : Math.max(600, Math.round((cueWeight(sentence) / totalWeight) * durationMs));
    const startMs = cursor;
    const endMs = isLast ? durationMs : Math.min(durationMs, startMs + sliceMs);
    cursor = endMs;
    return { startMs, endMs: Math.max(startMs + 250, endMs), text: sentence };
  });
}

/**
 * True when the line times are only `buildEvenTranscriptCues`' guess: back to
 * back from 0, each line as long as its share of the words. The engine gave no
 * times, so a line must not claim one (#793). Holds after a word or two of a
 * line is edited.
 */
export function transcriptCueTimesAreGuessed(cues: readonly TranscriptCue[]): boolean {
  if (cues.length < 2 || cues[0].startMs !== 0) return false;
  if (cues.some((cue, index) => index > 0 && cue.startMs !== cues[index - 1].endMs)) return false;
  const msPerWord = cues.map((cue) => (cue.endMs - cue.startMs) / cueWeight(cue.text));
  const middle = [...msPerWord].sort((a, b) => a - b)[Math.floor(cues.length / 2)];
  const uneven = cues.filter(
    (cue, index) =>
      Math.abs(msPerWord[index] - middle) > middle * 0.03 && cue.endMs - cue.startMs !== 600,
  ).length;
  return uneven <= cues.length / 4;
}

export function normalizeTranscriptCues(cues: TranscriptCue[]): TranscriptCue[] {
  return cues
    .map((cue) => {
      const startMs = Math.max(0, Math.round(Number(cue.startMs) || 0));
      const endMs = Math.max(startMs + 250, Math.round(Number(cue.endMs) || 0));
      const text = cue.text.replace(/\s+/g, " ").trim();
      const speaker = typeof cue.speaker === "string" ? cue.speaker.trim() : "";
      return {
        startMs,
        endMs,
        text,
        ...(speaker ? { speaker } : {}),
      };
    })
    .filter((cue) => cue.text.length > 0)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

function cueWeight(sentence: string): number {
  return Math.max(1, sentence.split(/\s+/).filter(Boolean).length);
}
