import { readWithLock } from "@/lib/walkthrough-lock-columns";
import type { createClient } from "@/utils/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type HomeWalkthroughRows = {
  data: unknown;
  error: unknown;
  /** False while the database has no lock columns yet. */
  hasLock?: boolean;
};

/**
 * What Home's list needs from each walkthrough besides its summary: when it
 * was made, which company owns it (for Delete), its page order (for the
 * picture's turn) and its lock. One read shared by all, not one each (KAL-985).
 */
export async function readHomeWalkthroughRows(
  supabase: Supabase,
  ids: string[],
): Promise<HomeWalkthroughRows> {
  try {
    const { answer: { data, error }, hasLock } = await readWithLock((lockColumns) => supabase
      .from("walkthroughs")
      .select(`id,created_at,organization_id,page_order${lockColumns}`)
      .in("id", ids)
      .is("deleted_at", null));
    return { data, error, hasLock };
  } catch (error) {
    return { data: null, error };
  }
}
