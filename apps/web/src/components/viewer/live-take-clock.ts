/**
 * How far into its recording this tab's live take is. The recorder keeps the
 * time (it leaves pauses out, as the sound file does); a mark on a Node, or a
 * Node dropped during the walk, reads it here so it lands on the same spot in
 * the sound.
 */
export type LiveTake = {
  walkthroughId: string;
  recordingId: string;
  elapsedMs: () => number;
};

let live: LiveTake | null = null;

export function setLiveTake(take: LiveTake) {
  live = take;
}

export function clearLiveTake(recordingId: string) {
  if (live?.recordingId === recordingId) live = null;
}

/** This tab's live take of this walk and where it is now, or null. */
export function liveTakeAt(walkthroughId: string): { recordingId: string; offsetMs: number } | null {
  if (!live || live.walkthroughId !== walkthroughId) return null;
  return { recordingId: live.recordingId, offsetMs: Math.max(0, Math.round(live.elapsedMs())) };
}

/**
 * Where a recording is now: from this tab's recorder when it is making it,
 * else from what the server knows about it.
 */
export function recordingOffsetMs(recording: {
  id: string;
  started_at: string;
  paused_at: string | null;
  paused_duration_ms: number | null;
}): number | null {
  if (live?.recordingId === recording.id) return Math.max(0, Math.round(live.elapsedMs()));
  const startedAt = Date.parse(recording.started_at);
  if (!Number.isFinite(startedAt)) return null;
  const pausedAt = recording.paused_at ? Date.parse(recording.paused_at) : Number.NaN;
  const now = Number.isFinite(pausedAt) ? pausedAt : Date.now();
  return Math.max(0, now - startedAt - (recording.paused_duration_ms ?? 0));
}
