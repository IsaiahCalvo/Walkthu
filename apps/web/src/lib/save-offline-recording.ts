import { computeRecordingDurationMs } from "@walkthrough/shared";
import { linkNodesToOfflineTake } from "@/lib/node-drop";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import type { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type SaveOfflineRecordingInput = {
  walkthroughId: string;
  /** Made on the device when Start could not reach the server. */
  recordingId: string;
  startedAt: string;
  endedAt: string;
  pausedDurationMs: number;
};
export type SaveOfflineRecordingResult =
  { ok: true; durationMs: number } | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A take kept on a device for longer than this is still saved, but its
// times are not trusted past it.
const OLDEST_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Adds the row for a take recorded with no connection (#571). Start could
 * not reach the server, so the device made the recording's id and recorded
 * on its own. The row goes in already ended, with the device's times kept
 * inside sane bounds, so it never holds the "one open recording" slot.
 * Saving twice (a retry after a lost answer) returns the stored row.
 */
export async function saveOfflineRecording(args: {
  supabase: SupabaseClient;
  userId: string;
  input: SaveOfflineRecordingInput;
  now?: Date;
}): Promise<SaveOfflineRecordingResult> {
  const { supabase, userId, input } = args;
  if (!input.walkthroughId || !UUID.test(input.recordingId)) {
    return { ok: false, reason: "Missing recording reference." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const existing = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, owner_id, duration_ms")
    .eq("id", input.recordingId)
    .maybeSingle();
  if (existing.data) {
    if (existing.data.walkthrough_id !== access.walkthroughId || existing.data.owner_id !== userId) {
      return { ok: false, reason: "Recording not found." };
    }
    return { ok: true, durationMs: existing.data.duration_ms ?? 0 };
  }

  const nowMs = (args.now ?? new Date()).getTime();
  const parsedEnd = Date.parse(input.endedAt);
  const endMs = Math.min(nowMs, Number.isFinite(parsedEnd) ? parsedEnd : nowMs);
  const parsedStart = Date.parse(input.startedAt);
  const startMs = Math.min(endMs, Math.max(nowMs - OLDEST_MS, Number.isFinite(parsedStart) ? parsedStart : endMs));
  const pausedDurationMs = Math.round(
    Math.min(endMs - startMs, Math.max(0, Number(input.pausedDurationMs) || 0)),
  );
  const startedAt = new Date(startMs).toISOString();
  const endedAt = new Date(endMs);
  const durationMs = computeRecordingDurationMs({ startedAt, endedAt, pausedDurationMs });

  const { error } = await supabase.from("audio_recordings").insert({
    id: input.recordingId,
    owner_id: userId,
    organization_id: access.organizationId,
    walkthrough_id: access.walkthroughId,
    client_id: input.recordingId,
    started_at: startedAt,
    ended_at: endedAt.toISOString(),
    duration_ms: durationMs,
    paused_duration_ms: pausedDurationMs,
  });
  if (error) {
    // Two tries raced: the other one saved it.
    if (error.code === "23505") {
      const again = await supabase
        .from("audio_recordings")
        .select("walkthrough_id, owner_id, duration_ms")
        .eq("id", input.recordingId)
        .maybeSingle();
      if (again.data && again.data.walkthrough_id === access.walkthroughId && again.data.owner_id === userId) {
        return { ok: true, durationMs: again.data.duration_ms ?? durationMs };
      }
    }
    return { ok: false, reason: "Could not save the recording." };
  }
  await linkNodesToOfflineTake({
    supabase,
    userId,
    walkthroughId: access.walkthroughId,
    recordingId: input.recordingId,
    startedAt,
    endedAt: endedAt.toISOString(),
  });
  return { ok: true, durationMs };
}
