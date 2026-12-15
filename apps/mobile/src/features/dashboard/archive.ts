import { supabase } from "@/lib/supabase";
import { cacheArchiveState, type LocalWalkthrough } from "@/storage/localDatabase";

/** Same owner check and soft archive as web's document-archive-actions. */
export async function setDocumentArchived(userId: string, document: LocalWalkthrough, archived: boolean) {
  if (document.owner_id !== userId) throw new Error("Only the owner can change the archive.");
  const archivedAt = archived ? new Date().toISOString() : null;
  const { data, error } = await supabase.from("walkthroughs")
    .update({ archived_at: archivedAt })
    .eq("id", document.id).eq("owner_id", userId).is("deleted_at", null)
    .select("id").maybeSingle();
  if (error || !data) throw new Error("Check your connection and sync the document first.");
  // If local storage is unavailable, the next refresh will repair the cache.
  await cacheArchiveState(userId, document.id, archivedAt).catch(() => undefined);
  return archivedAt;
}
