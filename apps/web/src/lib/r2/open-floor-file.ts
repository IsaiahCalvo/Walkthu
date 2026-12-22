import "server-only";

import type { createClient } from "@/utils/supabase/server";
import { presignGet, r2ConfigFromEnv, r2KeyForStoragePath } from "./r2-client";
import { r2ReadsEnabled } from "./r2-reads";

export type OpenedFloorFile = {
  /** A short-lived link for this server only; never hand it to the browser. */
  url: string;
  storagePath: string;
  originalFilename: string | null;
  format: string;
};

const LINK_SECONDS = 60;

/**
 * One plan file, or its first-page picture, from its R2 copy with a single
 * database call (KAL-980): `open_floor_file` checks that the signed-in person
 * may read the row, that the copy is current, and reserves the read. Null
 * means "go the old way": R2 off, no current copy, over the allowance, no
 * access, or a database without the function yet.
 */
export async function openFloorFile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  assetId: string,
  { firstPage = false }: { firstPage?: boolean } = {},
): Promise<OpenedFloorFile | null> {
  const config = r2ReadsEnabled() ? r2ConfigFromEnv() : null;
  if (!config) return null;
  try {
    const { data, error } = await supabase.rpc("open_floor_file", {
      p_asset_id: assetId,
      p_first_page: firstPage,
    });
    const row = !error && Array.isArray(data) ? data[0] : null;
    if (!row?.ready || typeof row.storage_path !== "string") return null;
    return {
      url: await presignGet(config, r2KeyForStoragePath(row.storage_path), {
        expiresIn: LINK_SECONDS,
        now: new Date(),
      }),
      storagePath: row.storage_path,
      originalFilename: row.original_filename ?? null,
      format: String(row.format ?? ""),
    };
  } catch {
    return null;
  }
}
