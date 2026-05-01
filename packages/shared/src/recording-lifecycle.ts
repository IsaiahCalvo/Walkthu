export type RecordingLifecycleState = "not_started" | "recording" | "paused" | "ended";

export function deriveRecordingLifecycleState(input: {
  recordingId: string | null;
  endedAt: string | null;
  pausedAt: string | null;
}): RecordingLifecycleState {
  if (!input.recordingId) return "not_started";
  if (input.endedAt) return "ended";
  if (input.pausedAt) return "paused";
  return "recording";
}

export function computePausedDurationMs(input: {
  existingPausedDurationMs: number | null;
  pausedAt: string | null;
  now: Date;
}): number {
  const existing = Math.max(0, input.existingPausedDurationMs ?? 0);
  if (!input.pausedAt) return existing;
  const pausedStartedAt = new Date(input.pausedAt).getTime();
  if (!Number.isFinite(pausedStartedAt)) return existing;
  return existing + Math.max(0, input.now.getTime() - pausedStartedAt);
}

export function computeRecordingDurationMs(input: {
  startedAt: string;
  endedAt: Date;
  pausedDurationMs: number | null;
}): number {
  const elapsedMs = input.endedAt.getTime() - new Date(input.startedAt).getTime();
  return Math.max(0, elapsedMs - Math.max(0, input.pausedDurationMs ?? 0));
}
