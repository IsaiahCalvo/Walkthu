import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import { readCuePages } from "@/lib/transcript-cue-pages";
import type { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/** When a Node was dropped, as the device that placed it knew it. */
export type NodeDrop = {
  /** How long ago, so a wrong device clock doesn't matter. */
  placedAgeMs?: number;
  /** This device's own recording at the time, and how far into it. */
  recordingId?: string;
  recordingOffsetMs?: number;
};

/** A Node sent within this long of its drop was dropped "now". */
const SENT_AT_ONCE_MS = 2_000;
/** As for an offline recording: a device's time isn't trusted past this. */
const OLDEST_MS = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PostgREST's answers for a column this database doesn't have yet. */
const isMissingColumn = (code: string | undefined) => code === "PGRST204" || code === "42703";

/**
 * Writes when a new Node was dropped, and links it to the recording that was
 * running then. A Node dropped with no signal is saved much later: the time of
 * the save, and whatever records at that moment, are not its own (KAL-1005).
 * Returns the recording it is linked to.
 */
export async function saveNodeDrop({
  supabase,
  userId,
  walkthroughId,
  nodeId,
  drop,
  now = Date.now(),
}: {
  supabase: SupabaseClient;
  userId: string;
  walkthroughId: string;
  nodeId: string;
  drop: NodeDrop;
  now?: number;
}): Promise<{ recordingId: string | null; droppedAtMs: number | null }> {
  const age = Number.isFinite(drop.placedAgeMs)
    ? Math.min(OLDEST_MS, Math.max(0, Math.round(drop.placedAgeMs!)))
    : 0;
  const late = age > SENT_AT_ONCE_MS;
  const placedAt = new Date(now - age).toISOString();
  const ownTake = drop.recordingId && UUID.test(drop.recordingId) ? drop.recordingId : null;
  const offset =
    ownTake && Number.isFinite(drop.recordingOffsetMs)
      ? Math.min(2_147_483_647, Math.max(0, Math.round(drop.recordingOffsetMs!)))
      : null;

  const recordingId = ownTake
    ? // Not there yet when the take was made offline too: saving it links it.
      await recordingOfWalk(supabase, walkthroughId, ownTake)
    : late
      ? await recordingAt(supabase, walkthroughId, userId, placedAt)
      : ((await findActiveWalkthroughRecording(supabase, walkthroughId))?.id ?? null);

  const change = {
    ...(recordingId ? { created_during_recording_id: recordingId } : {}),
    ...(late ? { created_at: placedAt } : {}),
  };
  const save = (fields: Record<string, unknown>) =>
    supabase.from("nodes").update(fields).eq("id", nodeId).eq("walkthrough_id", walkthroughId);
  if (offset !== null) {
    const { error } = await save({ ...change, recording_offset_ms: offset });
    if (!error) return { recordingId, droppedAtMs: offset };
    if (!isMissingColumn(error.code)) return { recordingId: null, droppedAtMs: null };
  }
  if (Object.keys(change).length > 0) await save(change);
  return { recordingId, droppedAtMs: offset };
}

async function recordingOfWalk(supabase: SupabaseClient, walkthroughId: string, id: string) {
  const { data } = await supabase
    .from("audio_recordings")
    .select("id")
    .eq("id", id)
    .eq("walkthrough_id", walkthroughId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** The recording that ran at a time, this person's own first. */
async function recordingAt(
  supabase: SupabaseClient,
  walkthroughId: string,
  userId: string,
  at: string,
) {
  const { data } = await supabase
    .from("audio_recordings")
    .select("id,owner_id")
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .lte("started_at", at)
    .or(`ended_at.is.null,ended_at.gte.${at}`)
    .order("started_at", { ascending: false })
    .limit(10);
  const rows = (data as { id: string; owner_id: string }[] | null) ?? [];
  return (rows.find((row) => row.owner_id === userId) ?? rows[0])?.id ?? null;
}

/** The two clocks (the server's for a Node, the device's for its take) may differ by a little. */
const CLOCK_SLACK_MS = 2_000;

/**
 * A take made with no signal gets its row last, after the Nodes dropped during
 * it: links them now. Best effort, the recording itself is saved.
 */
export async function linkNodesToOfflineTake({
  supabase,
  userId,
  walkthroughId,
  recordingId,
  startedAt,
  endedAt,
}: {
  supabase: SupabaseClient;
  userId: string;
  walkthroughId: string;
  recordingId: string;
  startedAt: string;
  endedAt: string;
}): Promise<void> {
  const { error } = await supabase
    .from("nodes")
    .update({ created_during_recording_id: recordingId })
    .eq("walkthrough_id", walkthroughId)
    .eq("owner_id", userId)
    .is("created_during_recording_id", null)
    .is("deleted_at", null)
    .gte("created_at", new Date(Date.parse(startedAt) - CLOCK_SLACK_MS).toISOString())
    .lte("created_at", new Date(Date.parse(endedAt) + CLOCK_SLACK_MS).toISOString());
  if (error) console.warn("[offline-recording] could not link its Nodes", { recordingId, code: error.code });
}

/**
 * Where in its recording a Node was dropped: the device's own time, else worked
 * out from the times when nothing was paused. Null when it can't be known.
 */
export function nodeDroppedAtMs(input: {
  offsetMs: number | null | undefined;
  createdAt: string | null | undefined;
  recording: { started_at: string; duration_ms: number | null; paused_duration_ms?: number | null } | null | undefined;
}): number | null {
  const { offsetMs, createdAt, recording } = input;
  if (!recording) return null;
  let at = offsetMs ?? null;
  if (at === null) {
    if (!createdAt || (recording.paused_duration_ms ?? 0) > 0) return null;
    at = Date.parse(createdAt) - Date.parse(recording.started_at);
    if (!Number.isFinite(at)) return null;
  }
  return Math.max(0, recording.duration_ms === null ? at : Math.min(at, recording.duration_ms));
}

/** Each Node's saved spot in its recording, by Node id. Empty on a database without them. */
export async function loadNodeOffsets(
  supabase: SupabaseClient,
  walkthroughId: string,
): Promise<ReadonlyMap<string, number>> {
  try {
    const { data, error } = await readCuePages<{ id: string; recording_offset_ms: number }>((start, end) =>
      supabase
        .from("nodes")
        .select("id,recording_offset_ms")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .not("recording_offset_ms", "is", null)
        .order("id")
        .range(start, end),
    );
    if (error || !data) return new Map();
    return new Map(data.map((row) => [row.id, row.recording_offset_ms]));
  } catch {
    return new Map();
  }
}
