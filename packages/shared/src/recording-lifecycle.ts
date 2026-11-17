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

/**
 * The end time to store for a recording (KAL-684). A recording stopped while
 * offline is ended later, once the app reaches the server; `requested` is when
 * Stop was pressed. It is kept between the start and `now`, so a wrong device
 * clock can never make a recording longer than it could be, or end before it
 * began. No (or an unreadable) request means "now".
 */
export function clampedRecordingEnd(input: {
  requested?: string | null;
  startedAt: string;
  now: Date;
}): Date {
  const nowMs = input.now.getTime();
  const requestedMs = input.requested ? Date.parse(input.requested) : Number.NaN;
  if (!Number.isFinite(requestedMs)) return new Date(nowMs);
  const startedMs = Date.parse(input.startedAt);
  const floor = Number.isFinite(startedMs) ? startedMs : -Infinity;
  return new Date(Math.min(nowMs, Math.max(floor, requestedMs)));
}
