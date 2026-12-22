import type { createClient } from "@/utils/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type HomeWalkthroughRows = { data: unknown; error: unknown };

/**
 * What Home's list needs from each walkthrough besides its summary: when it
 * was made, which company owns it (for Delete) and its page order (for the
 * picture's turn). One read shared by all three, not one each (KAL-985).
 */
export async function readHomeWalkthroughRows(
  supabase: Supabase,
  ids: string[],
): Promise<HomeWalkthroughRows> {
  try {
    const { data, error } = await supabase
      .from("walkthroughs")
      .select("id,created_at,organization_id,page_order")
      .in("id", ids)
      .is("deleted_at", null);
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}
