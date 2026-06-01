import { pgrErrorFields } from "./errors";
import { mapAudioRanges } from "./details-mappers";
import type { AudioRangeRecord } from "./types";
import type { RawRange } from "./details-mappers";

type QueryResult<T> = { data: T | null; error: unknown };

type QueryBuilder<T> = PromiseLike<QueryResult<T>> & {
  eq(column: string, value: string): QueryBuilder<T>;
  is(column: string, value: null): QueryBuilder<T>;
  not(column: string, operator: string, value: null): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
};

type TableBuilder<T> = {
  select(columns: string): QueryBuilder<T>;
};

type SupabaseClient = {
  from<T = unknown>(table: string): TableBuilder<T>;
};

export async function loadAudioRanges({
  supabase,
  walkthroughId,
  ownerId,
  playbackRecordingId,
}: {
  supabase: unknown;
  walkthroughId: string;
  ownerId: string;
  playbackRecordingId: string | null;
}): Promise<AudioRangeRecord[]> {
  if (!playbackRecordingId) return [];

  const db = supabase as SupabaseClient;
  const { data: rangeRows, error: rangeErr } = await db
    .from<RawRange[]>("audio_ranges")
    .select("id,recording_id,node_id,start_ms,end_ms,duration_ms")
    .eq("recording_id", playbackRecordingId)
    .eq("owner_id", ownerId)
    .is("deleted_at", null)
    .not("node_id", "is", null)
    .order("start_ms", { ascending: true });

  if (rangeErr) {
    console.error("[getWalkthroughDetails:audioRanges]", {
      walkthroughId,
      ...pgrErrorFields(rangeErr),
    });
  }

  return mapAudioRanges(rangeRows);
}
