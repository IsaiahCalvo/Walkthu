import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type PurgeClaim = {
  walkthroughId: string;
  ownerId: string;
  storageOwnerIds: string[];
  claimId: string;
};

export async function purgeDeletedWalkthroughs(
  admin: AdminClient,
  limit = 10,
): Promise<{ claimed: number; purged: number; failed: number }> {
  const { data, error } = await admin.rpc(
    "claim_walkthrough_deletion_purges",
    { p_limit: limit },
  );
  if (error) return { claimed: 0, purged: 0, failed: 1 };

  const claims = (Array.isArray(data) ? data : [])
    .map(parsePurgeClaim)
    .filter((claim): claim is PurgeClaim => claim !== null);
  let purged = 0;
  let failed = 0;

  for (const claim of claims) {
    try {
      const paths = await collectWalkthroughStoragePaths(admin, claim);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error: removeError } = await admin.storage
          .from("walkthrough-assets")
          .remove(paths.slice(offset, offset + 100));
        if (removeError) throw removeError;
      }

      const { data: completed, error: completeError } = await admin.rpc(
        "complete_walkthrough_deletion_purge",
        {
          p_walkthrough_id: claim.walkthroughId,
          p_purge_claim_id: claim.claimId,
        },
      );
      if (completeError || completed !== true) {
        throw completeError ?? new Error("walkthrough_purge_claim_lost");
      }
      purged += 1;
    } catch {
      failed += 1;
      await admin.rpc("release_walkthrough_deletion_purge", {
        p_walkthrough_id: claim.walkthroughId,
        p_purge_claim_id: claim.claimId,
      });
    }
  }

  return { claimed: claims.length, purged, failed };
}

function parsePurgeClaim(value: unknown): PurgeClaim | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.walkthrough_id !== "string" ||
    typeof row.owner_id !== "string" ||
    !Array.isArray(row.storage_owner_ids) ||
    !row.storage_owner_ids.every((id) => typeof id === "string") ||
    typeof row.purge_claim_id !== "string"
  ) {
    return null;
  }
  return {
    walkthroughId: row.walkthrough_id,
    ownerId: row.owner_id,
    storageOwnerIds: row.storage_owner_ids,
    claimId: row.purge_claim_id,
  };
}

async function collectWalkthroughStoragePaths(
  admin: AdminClient,
  claim: PurgeClaim,
) {
  const paths = new Set<string>();
  for (const table of [
    "floor_assets",
    "media_assets",
    "audio_recordings",
    "transcripts",
    "tts_assets",
  ]) {
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await admin
        .from(table)
        .select("storage_path")
        .eq("walkthrough_id", claim.walkthroughId)
        .range(offset, offset + 499);
      if (error) throw error;
      const rows = data ?? [];
      for (const row of rows) {
        if (typeof row.storage_path === "string" && row.storage_path) {
          paths.add(row.storage_path);
        }
      }
      if (rows.length < 500) break;
    }
  }

  for (const ownerId of new Set([claim.ownerId, ...claim.storageOwnerIds])) {
    for (const prefix of [
      `${ownerId}/walkthroughs/${claim.walkthroughId}`,
      `${ownerId}/${claim.walkthroughId}`,
    ]) {
      for (const path of await listStorageTree(admin, prefix)) paths.add(path);
    }
  }
  return [...paths];
}

async function listStorageTree(admin: AdminClient, root: string) {
  const files: string[] = [];
  const folders = [root];
  while (folders.length > 0) {
    const folder = folders.shift()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await admin.storage
        .from("walkthrough-assets")
        .list(folder, {
          limit: 100,
          offset,
          sortBy: { column: "name", order: "asc" },
        });
      if (error) throw error;
      const entries = data ?? [];
      for (const entry of entries) {
        const path = `${folder}/${entry.name}`;
        if (entry.id) files.push(path);
        else folders.push(path);
      }
      if (entries.length < 100) break;
    }
  }
  return files;
}
