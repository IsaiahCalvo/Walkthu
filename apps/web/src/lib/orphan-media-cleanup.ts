import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/**
 * Hides photo and video rows whose file never arrived (KAL-697).
 *
 * A web upload makes its media row first, then sends the file. If the page
 * is closed or reloaded while the file is on its way, the clean-up call dies
 * with the page and the row stays with nothing behind it: it counts as media
 * on the Node and shows as a broken photo.
 *
 * A row is a candidate only when nothing has touched it since it was made
 * (attach and finalize both update it), it is over an hour old (an upload in
 * flight is never caught), and it is under two weeks old (older rows were
 * checked by earlier runs). Each candidate's file is looked up in Storage, and
 * only a row whose file is really missing is soft-deleted, so a real photo is
 * never hidden. The phone app uploads the file before it writes the row.
 */
export const ORPHAN_MEDIA_MIN_AGE_MS = 60 * 60 * 1000;
export const ORPHAN_MEDIA_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const BUCKET = "walkthrough-assets";

type Row = { id: string; storage_path: string | null; created_at: string; updated_at: string };

export async function softDeleteOrphanMediaRows(
  admin: AdminClient,
  { limit = 100, now = Date.now() }: { limit?: number; now?: number } = {},
): Promise<{ checked: number; hidden: number; failed: number }> {
  const { data, error } = await admin
    .from("media_assets")
    .select("id,storage_path,created_at,updated_at")
    .is("deleted_at", null)
    .lt("created_at", new Date(now - ORPHAN_MEDIA_MIN_AGE_MS).toISOString())
    .gt("created_at", new Date(now - ORPHAN_MEDIA_MAX_AGE_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { checked: 0, hidden: 0, failed: 1 };

  const candidates = ((data ?? []) as Row[]).filter(
    (row) => row.storage_path && Date.parse(row.updated_at) === Date.parse(row.created_at),
  );
  let hidden = 0;
  let failed = 0;
  for (const row of candidates) {
    const exists = await fileExists(admin, row.storage_path!);
    if (exists === null) {
      failed += 1;
      continue;
    }
    if (exists) continue;
    // Only if it is still untouched: an attach that lands meanwhile wins.
    const { error: updateError } = await admin
      .from("media_assets")
      .update({ deleted_at: new Date(now).toISOString() })
      .eq("id", row.id)
      .eq("updated_at", row.updated_at)
      .is("deleted_at", null);
    if (updateError) failed += 1;
    else hidden += 1;
  }
  return { checked: candidates.length, hidden, failed };
}

/** True or false when Storage answered; null when it could not be asked. */
async function fileExists(admin: AdminClient, storagePath: string): Promise<boolean | null> {
  const slash = storagePath.lastIndexOf("/");
  const folder = slash >= 0 ? storagePath.slice(0, slash) : "";
  const name = slash >= 0 ? storagePath.slice(slash + 1) : storagePath;
  try {
    const { data, error } = await admin.storage
      .from(BUCKET)
      .list(folder, { search: name, limit: 10 });
    if (error) return null;
    return (data ?? []).some((item) => item.name === name);
  } catch {
    return null;
  }
}
