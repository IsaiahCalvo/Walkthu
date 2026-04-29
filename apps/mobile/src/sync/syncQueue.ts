import NetInfo from "@react-native-community/netinfo";
import { supabase } from "@/lib/supabase";
import {
  listOutboxOperations,
  markOutboxFailed,
  markOutboxSynced,
  upsertCachedWalkthroughs,
} from "@/storage/localDatabase";

export async function cacheRemoteWalkthroughs() {
  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id,name,address,status,owner_id,updated_at")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    throw error;
  }

  await upsertCachedWalkthroughs(data ?? []);
}

export async function syncOutbox() {
  const state = await NetInfo.fetch();
  if (!state.isConnected) {
    return { synced: 0, skipped: true };
  }

  const operations = await listOutboxOperations();
  let synced = 0;

  for (const operation of operations) {
    try {
      const payload = JSON.parse(operation.payload) as Record<string, unknown>;
      const { error } = await supabase
        .from(operation.entity)
        .upsert(payload, { onConflict: "id" });

      if (error) {
        throw error;
      }

      await markOutboxSynced(operation.id);
      synced += 1;
    } catch (error) {
      await markOutboxFailed(
        operation.id,
        error instanceof Error ? error.message : "Unknown sync error",
      );
    }
  }

  return { synced, skipped: false };
}
