import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/**
 * Removes Storage files of media rows that have stayed deleted for a day.
 * Deletes keep the file at first so undo can restore it.
 */
export async function purgeDeletedMediaFiles(
  admin: AdminClient,
  limit = 50,
): Promise<{ claimed: number; purged: number; failed: number }> {
  const rpc = admin.rpc.bind(admin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  const { data, error } = await rpc("list_purgeable_deleted_media_paths", {
    p_limit: limit,
  });
  if (error) return { claimed: 0, purged: 0, failed: 1 };
  const paths = (Array.isArray(data) ? data : [])
    .map((row) =>
      row && typeof row === "object"
        ? (row as { storage_path?: unknown }).storage_path
        : null,
    )
    .filter(
      (path): path is string => typeof path === "string" && path.length > 0,
    );
  if (paths.length === 0) return { claimed: 0, purged: 0, failed: 0 };
  const { error: removeError } = await admin.storage
    .from("walkthrough-assets")
    .remove(paths);
  return removeError
    ? { claimed: paths.length, purged: 0, failed: 1 }
    : { claimed: paths.length, purged: paths.length, failed: 0 };
}
