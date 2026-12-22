// A walk's floors and page order: read from the server when there is signal,
// and kept on the phone for when there is none.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { readOrder, type FloorLayout } from "@/lib/planLayout";

const layoutKey = (userId: string, walkthroughId: string) => `walkthrough.pages.${userId}.${walkthroughId}`;

/** The floors last kept on this phone, or undefined when there are none it can read. */
export async function savedWalkLayout(userId: string, walkthroughId: string): Promise<FloorLayout | undefined> {
  try {
    const value = JSON.parse(await AsyncStorage.getItem(layoutKey(userId, walkthroughId)) ?? "null");
    if (Array.isArray(value?.floors) && value.floors.every((row: { id: unknown; name: unknown }) =>
      typeof row?.id === "string" && typeof row.name === "string")) {
      return { floors: value.floors, order: readOrder(value.order) };
    }
  } catch { /* An unreadable cache must not prevent the next refresh. */ }
  return undefined;
}

/**
 * The floors as the server has them, or null when it can't be reached. order
 * is undefined when only the page order could not be read. Call keep() to
 * save them on the phone.
 */
export async function remoteWalkLayout(userId: string, walkthroughId: string) {
  const [plans, order] = await Promise.allSettled([
    supabase.from("floors").select("id,name,active_asset_id")
      .eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("level_index").order("id"),
    supabase.from("walkthroughs").select("page_order").eq("id", walkthroughId).maybeSingle(),
  ]);
  if (plans.status !== "fulfilled" || plans.value.error) return null;
  const raw = order.status === "fulfilled" && !order.value.error && order.value.data
    ? order.value.data.page_order : undefined;
  const floors = plans.value.data ?? [];
  return {
    floors,
    order: raw === undefined ? undefined : readOrder(raw),
    keep: async () => {
      if (raw === undefined) return;
      await AsyncStorage.setItem(layoutKey(userId, walkthroughId), JSON.stringify({ floors, order: raw })).catch(() => {});
    },
  };
}
