import {
  computePausedDurationMs,
  computeRecordingDurationMs,
} from "@walkthrough/shared";
import type { createSupabaseAdminClient } from "@/lib/supabase-admin";

// KAL-820: a web recording ends when its tab closes (the tab sends a last
// "stopped" note on its way out). If the laptop dies or the browser crashes,
// no note comes, and the row would stay "recording" for good: it would block
// the next recording on that walkthrough and stamp new Nodes onto a dead
// take. So an open recording that has recorded longer than this counts as
// ended. The upload cap (100 MB at 96 kbps) is about 2.3 hours, so no real
// web take records this long. Pauses don't count toward it (#599): a take
// paused over lunch is still going.
export const STALE_RECORDING_MS = 3 * 60 * 60 * 1000;
// A take left paused this long counts as ended, at its pause: a tab that
// died while paused sends no note either.
export const STALE_PAUSE_MS = 3 * 60 * 60 * 1000;

export function staleRecordingCutoff(now: Date): string {
  return new Date(now.getTime() - STALE_RECORDING_MS).toISOString();
}

type OpenRecording = {
  started_at: string;
  ended_at: string | null;
  paused_at?: string | null;
  paused_duration_ms?: number | null;
};

/** How long an open take has recorded by `now`, pauses left out. */
function recordedMs(recording: OpenRecording, startedMs: number, nowMs: number): number {
  const pausedAtMs = recording.paused_at ? Date.parse(recording.paused_at) : Number.NaN;
  const openPauseMs = Number.isFinite(pausedAtMs) ? Math.max(0, nowMs - pausedAtMs) : 0;
  return nowMs - startedMs - (recording.paused_duration_ms ?? 0) - openPauseMs;
}

/**
 * True while a recording still counts as going: open, recorded under 3
 * hours (pauses left out), and not paused for 3 hours.
 */
export function isLiveRecording(recording: OpenRecording, now: Date): boolean {
  if (recording.ended_at !== null) return false;
  const startedMs = Date.parse(recording.started_at);
  if (!Number.isFinite(startedMs)) return false;
  const nowMs = now.getTime();
  const pausedAtMs = recording.paused_at ? Date.parse(recording.paused_at) : Number.NaN;
  if (Number.isFinite(pausedAtMs) && nowMs - pausedAtMs >= STALE_PAUSE_MS) return false;
  return recordedMs(recording, startedMs, nowMs) < STALE_RECORDING_MS;
}

/**
 * Where to close a recording nobody stopped. We can't know when the tab
 * died, so: at its pause if it was paused (no audio after that), else when
 * it had recorded 3 hours (pauses left out), never later than now.
 */
export function staleRecordingEnd(
  row: {
    started_at: string;
    paused_at: string | null;
    paused_duration_ms: number | null;
  },
  now: Date,
): { endedAt: Date; durationMs: number; pausedDurationMs: number } {
  const startedMs = Date.parse(row.started_at);
  const pausedMs = row.paused_at ? Date.parse(row.paused_at) : Number.NaN;
  const capMs = Math.min(
    now.getTime(),
    startedMs + STALE_RECORDING_MS + Math.max(0, row.paused_duration_ms ?? 0),
  );
  const endMs =
    Number.isFinite(pausedMs) && pausedMs >= startedMs && pausedMs < capMs
      ? pausedMs
      : capMs;
  const endedAt = new Date(endMs);
  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at,
    now: endedAt,
  });
  const durationMs = computeRecordingDurationMs({
    startedAt: row.started_at,
    endedAt,
    pausedDurationMs,
  });
  return { endedAt, durationMs, pausedDurationMs };
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type StaleRecordingTotals = { found: number; ended: number; failed: number };

/**
 * Ends open recordings that are no longer live (see isLiveRecording), for
 * one walkthrough or all.
 * Runs with the service role: the stale take may belong to someone else,
 * and the rule is time alone. Each update only lands on a row that is
 * still open, so a late Stop or tab-close note is never overwritten.
 */
export async function endStaleRecordings(
  admin: AdminClient,
  options: { walkthroughId?: string; now?: Date; limit?: number } = {},
): Promise<StaleRecordingTotals> {
  const now = options.now ?? new Date();
  let query = admin
    .from("audio_recordings")
    .select("id,started_at,paused_at,paused_duration_ms")
    .is("ended_at", null)
    .is("deleted_at", null)
    .lt("started_at", staleRecordingCutoff(now));
  if (options.walkthroughId) query = query.eq("walkthrough_id", options.walkthroughId);
  const { data, error } = await query
    .order("started_at", { ascending: true })
    .limit(options.limit ?? 100);
  if (error) return { found: 0, ended: 0, failed: 1 };

  // Started over 3 hours ago is only the first cut: a take with pauses in
  // it can still be going (#599).
  const stale = (data ?? []).filter((row) => !isLiveRecording({ ...row, ended_at: null }, now));
  const totals: StaleRecordingTotals = { found: stale.length, ended: 0, failed: 0 };
  for (const row of stale) {
    const end = staleRecordingEnd(row, now);
    const { error: updateError } = await admin
      .from("audio_recordings")
      .update({
        ended_at: end.endedAt.toISOString(),
        duration_ms: end.durationMs,
        paused_at: null,
        paused_duration_ms: end.pausedDurationMs,
      })
      .eq("id", row.id)
      .is("ended_at", null);
    if (updateError) totals.failed += 1;
    else totals.ended += 1;
  }
  return totals;
}
