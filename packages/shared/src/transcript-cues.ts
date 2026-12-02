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
  const sentences = splitTranscriptSentences(input.text);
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

function splitTranscriptSentences(text: string): string[] {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return [];
  const sentences = trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [trimmed];
  return sentences.map((sentence) => sentence.trim()).filter(Boolean);
}

function cueWeight(sentence: string): number {
  return Math.max(1, sentence.split(/\s+/).filter(Boolean).length);
}
