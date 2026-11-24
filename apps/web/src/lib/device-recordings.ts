import type { RecordingLevelProfile, RecordingPauseSpan } from "@walkthrough/shared";
import { staleRecordingCutoff } from "@/lib/stale-recordings";
import type { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

// Several devices can record one walk at once (Nightly flag
// `multi-device-recording`). These read the device columns on
// audio_recordings. Until the database has them, every read here reports
// "unavailable" so callers fall back to one recording per walk.

export type LiveDeviceRecording = {
  id: string;
  owner_id: string;
  started_at: string;
  paused_at: string | null;
  device_id: string | null;
  device_label: string | null;
};

export type RecordingDeviceFields = {
  device_id: string | null;
  device_label: string | null;
  pause_spans: RecordingPauseSpan[];
  level_profile: RecordingLevelProfile | null;
};

/** Open recordings on a walk (under three hours old), newest first. */
export async function listLiveDeviceRecordings(
  supabase: SupabaseClient,
  walkthroughId: string,
): Promise<LiveDeviceRecording[] | "unavailable"> {
  const { data, error } = await supabase
    .from("audio_recordings")
    .select("id,owner_id,started_at,paused_at,device_id,device_label")
    .eq("walkthrough_id", walkthroughId)
    .is("ended_at", null)
    .is("deleted_at", null)
    .gte("started_at", staleRecordingCutoff(new Date()))
    .order("started_at", { ascending: false });
  if (error) return "unavailable";
  return (data ?? []) as LiveDeviceRecording[];
}

/** Device fields for every recording on a walk, by recording id. */
export async function loadRecordingDeviceFields(
  supabase: SupabaseClient,
  walkthroughId: string,
): Promise<Map<string, RecordingDeviceFields>> {
  const fields = new Map<string, RecordingDeviceFields>();
  const { data, error } = await supabase
    .from("audio_recordings")
    .select("id,device_id,device_label,pause_spans,level_profile")
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null);
  if (error || !data) return fields;
  for (const row of data as (RecordingDeviceFields & { id: string })[]) {
    fields.set(row.id, {
      device_id: row.device_id ?? null,
      device_label: row.device_label ?? null,
      pause_spans: Array.isArray(row.pause_spans) ? row.pause_spans : [],
      level_profile: row.level_profile ?? null,
    });
  }
  return fields;
}

const MAX_PAUSES = 500;
const MAX_LEVELS = 6 * 60 * 60; // six hours at one per second

/** Checks a pause list and loudness trace a device sends. Null if invalid. */
export function cleanDeviceTrace(input: {
  pauseSpans?: unknown;
  levelProfile?: unknown;
}): { pauseSpans: RecordingPauseSpan[]; levelProfile: RecordingLevelProfile | null } | null {
  const rawPauses = input.pauseSpans ?? [];
  if (!Array.isArray(rawPauses) || rawPauses.length > MAX_PAUSES) return null;
  const pauseSpans: RecordingPauseSpan[] = [];
  for (const pause of rawPauses) {
    const offsetMs = Number((pause as RecordingPauseSpan)?.offsetMs);
    const ms = Number((pause as RecordingPauseSpan)?.ms);
    if (!Number.isFinite(offsetMs) || !Number.isFinite(ms) || offsetMs < 0 || ms < 0) {
      return null;
    }
    if (ms > 0) pauseSpans.push({ offsetMs: Math.round(offsetMs), ms: Math.round(ms) });
  }

  let levelProfile: RecordingLevelProfile | null = null;
  if (input.levelProfile !== undefined && input.levelProfile !== null) {
    const raw = input.levelProfile as RecordingLevelProfile;
    const stepMs = Number(raw?.stepMs);
    if (
      !Number.isFinite(stepMs) ||
      stepMs < 250 ||
      stepMs > 10_000 ||
      !Array.isArray(raw.levels) ||
      raw.levels.length > MAX_LEVELS
    ) {
      return null;
    }
    const levels = raw.levels.map((level) => Number(level));
    if (levels.some((level) => !Number.isFinite(level) || level < 0 || level > 100)) {
      return null;
    }
    levelProfile = { stepMs: Math.round(stepMs), levels: levels.map(Math.round) };
  }
  return { pauseSpans, levelProfile };
}
