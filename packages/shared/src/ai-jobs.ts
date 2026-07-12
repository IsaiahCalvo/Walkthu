export const AI_JOB_STATUSES = [
  "queued",
  "running",
  "retrying",
  "succeeded",
  "failed",
  "canceled",
  "superseded",
] as const;

export type AiJobStatus = (typeof AI_JOB_STATUSES)[number];

export const AI_JOB_SURFACES = [
  "transcription",
  "transcript_cleaning",
  "meeting_notes",
  "tts",
] as const;

export type AiJobSurface = (typeof AI_JOB_SURFACES)[number];
