import { supabase } from "@/lib/supabase";
import type { PlanMark } from "@/features/capture/marks";

export const REMOTE_MARK_PAGE_SIZE = 500;

/** One batch of a walk's marks as the server has them, deleted ones included. */
export async function remoteMarks(walkthroughId: string, offset: number): Promise<PlanMark[]> {
  const { data, error } = await supabase.from("annotations")
    .select("id,walkthrough_id,floor_id,page_index,version,deleted_at,kind,stroke,updated_at")
    .eq("walkthrough_id", walkthroughId).order("id").range(offset, offset + REMOTE_MARK_PAGE_SIZE - 1);
  if (error) throw error;
  return (data ?? []) as PlanMark[];
}
