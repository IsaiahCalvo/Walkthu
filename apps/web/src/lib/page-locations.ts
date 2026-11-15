import "server-only";

import type { createClient } from "@/utils/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type PageLocationValues = {
  building: string | null;
  wing: string | null;
  floor_label: string | null;
};

/**
 * Updates the page's row, or adds one. The row's owner never changes after it
 * is added (the database refuses that), so this is not a single upsert.
 */
export async function writePageLocation(
  supabase: SupabaseServerClient,
  input: {
    ownerId: string;
    walkthroughId: string;
    floorId: string;
    pageIndex: number;
    values: PageLocationValues;
  },
): Promise<boolean> {
  const { data: existing, error: lookupError } = await supabase
    .from("page_locations")
    .select("id")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("floor_id", input.floorId)
    .eq("page_index", input.pageIndex)
    .maybeSingle();
  if (lookupError) return false;
  if (existing) {
    const { error } = await supabase
      .from("page_locations")
      .update(input.values)
      .eq("id", (existing as { id: string }).id);
    return !error;
  }
  const { error } = await supabase.from("page_locations").insert({
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    floor_id: input.floorId,
    page_index: input.pageIndex,
    ...input.values,
  });
  return !error;
}

/**
 * A copied page keeps its Building, Wing and Floor. Best effort: the copy has
 * already saved, and a missing value is easy to set again.
 */
export async function copyPageLocation(
  supabase: SupabaseServerClient,
  input: {
    ownerId: string;
    walkthroughId: string;
    floorId: string;
    fromPageIndex: number;
    toPageIndex: number;
  },
): Promise<void> {
  try {
    const { data, error } = await supabase
      .from("page_locations")
      .select("building,wing,floor_label")
      .eq("walkthrough_id", input.walkthroughId)
      .eq("floor_id", input.floorId)
      .eq("page_index", input.fromPageIndex)
      .maybeSingle();
    if (error || !data) return;
    await writePageLocation(supabase, {
      ownerId: input.ownerId,
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      pageIndex: input.toPageIndex,
      values: data as PageLocationValues,
    });
  } catch {
    // See above: the page copy itself has already succeeded.
  }
}
