import {
  clampedRecordingEnd,
  computePausedDurationMs,
  computeRecordingDurationMs,
} from "@walkthrough/shared";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import type { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type EndWalkthroughRecordingInput = {
  recordingId: string;
  /**
   * When Stop was pressed, if it is later than now (KAL-684). A recording
   * stopped offline is ended once the app is back online; this keeps its
   * length to the moment the user stopped. Kept between the start and now.
   */
  endedAt?: string;
  /**
   * The paused time the device counted (#571). A pause sent while offline
   * can reach the server after the end, too late to count; the larger of the
   * two totals is kept, never more than the take's whole span.
   */
  pausedDurationMs?: number;
};
export type EndWalkthroughRecordingResult =
  { ok: true; durationMs: number } | { ok: false; reason: string };

/** The larger of the server's and the device's paused totals, within the span. */
export function withDevicePausedMs(args: {
  serverPausedMs: number;
  devicePausedMs: number | undefined;
  spanMs: number;
}): number {
  const device = args.devicePausedMs;
  if (typeof device !== "number" || !Number.isFinite(device) || device <= args.serverPausedMs) {
    return args.serverPausedMs;
  }
  return Math.max(args.serverPausedMs, Math.min(Math.round(device), Math.max(0, args.spanMs)));
}

/**
 * Closes a recording's row. Shared by the Stop action and the note a tab
 * sends as it closes (KAL-820). Ending twice is a no-op that returns the
 * stored length. `walkthroughId`, when given, must be the row's own.
 */
export async function endWalkthroughRecording(args: {
  supabase: SupabaseClient;
  userId: string;
  input: EndWalkthroughRecordingInput;
  walkthroughId?: string;
}): Promise<EndWalkthroughRecordingResult> {
  const { supabase, userId, input } = args;
  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select(
      "id, walkthrough_id, started_at, ended_at, duration_ms, paused_at, paused_duration_ms",
    )
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return {
      ok: false,
      reason: lookupErr ? "Could not load recording." : "Recording not found.",
    };
  }
  if (args.walkthroughId && row.walkthrough_id !== args.walkthroughId) {
    return { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Recording not found." };

  if (row.ended_at) {
    return { ok: true, durationMs: row.duration_ms ?? 0 };
  }

  const endedAt = clampedRecordingEnd({
    requested: input.endedAt,
    startedAt: row.started_at,
    now: new Date(),
  });
  const serverPausedMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: endedAt,
  });
  const pausedDurationMs = withDevicePausedMs({
    serverPausedMs,
    devicePausedMs: input.pausedDurationMs,
    spanMs: endedAt.getTime() - new Date(row.started_at).getTime(),
  });
  const durationMs = computeRecordingDurationMs({
    startedAt: row.started_at,
    endedAt,
    pausedDurationMs,
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      ended_at: endedAt.toISOString(),
      duration_ms: durationMs,
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId);
  if (updateErr) {
    return { ok: false, reason: updateErr.message };
  }

  return { ok: true, durationMs };
}
