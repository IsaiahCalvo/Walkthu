import { staleRecordingCutoff } from "@/lib/stale-recordings";
import type { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

// A take open longer than three hours counts as ended (KAL-820), so new
// Nodes and media are never stamped onto a recording a crashed tab left open.
export async function findActiveWalkthroughRecording(
  supabase: SupabaseClient,
  walkthroughId: string,
): Promise<{ id: string; owner_id: string; started_at: string } | null> {
  const { data } = await supabase
    .from("audio_recordings")
    .select("id,owner_id,started_at")
    .eq("walkthrough_id", walkthroughId)
    .is("ended_at", null)
    .is("deleted_at", null)
    .gte("started_at", staleRecordingCutoff(new Date()))
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data ?? null;
}
