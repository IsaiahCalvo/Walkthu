import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type PurgeClaim = {
  entityId: string;
  objectNames: string[];
  claimId: string;
};

type PurgeResult = { claimed: number; purged: number; failed: number };

export function purgeDeletedWalkthroughs(
  admin: AdminClient,
  limit = 10,
): Promise<PurgeResult> {
  return purgeClaimedObjects(admin, {
    claimRpc: "claim_walkthrough_deletion_purges",
    completeRpc: "complete_walkthrough_deletion_purge",
    releaseRpc: "release_walkthrough_deletion_purge",
    idColumn: "walkthrough_id",
    idArgument: "p_walkthrough_id",
    limit,
  });
}

export function purgeDeletedAudioRecordings(
  admin: AdminClient,
  limit = 25,
): Promise<PurgeResult> {
  return purgeClaimedObjects(admin, {
    claimRpc: "claim_audio_recording_deletion_purges",
    completeRpc: "complete_audio_recording_deletion_purge",
    releaseRpc: "release_audio_recording_deletion_purge",
    idColumn: "recording_id",
    idArgument: "p_recording_id",
    limit,
  });
}

async function purgeClaimedObjects(
  admin: AdminClient,
  options: {
    claimRpc: string;
    completeRpc: string;
    releaseRpc: string;
    idColumn: string;
    idArgument: string;
    limit: number;
  },
): Promise<PurgeResult> {
  const { data, error } = await admin.rpc(options.claimRpc, {
    p_limit: options.limit,
  });
  if (error) return { claimed: 0, purged: 0, failed: 1 };

  const claims = (Array.isArray(data) ? data : [])
    .map((value) => parsePurgeClaim(value, options.idColumn))
    .filter((claim): claim is PurgeClaim => claim !== null);
  let purged = 0;
  let failed = 0;

  for (const claim of claims) {
    try {
      for (let offset = 0; offset < claim.objectNames.length; offset += 100) {
        const { error: removeError } = await admin.storage
          .from("walkthrough-assets")
          .remove(claim.objectNames.slice(offset, offset + 100));
        if (removeError) throw removeError;
      }

      const { data: completed, error: completeError } = await admin.rpc(
        options.completeRpc,
        {
          [options.idArgument]: claim.entityId,
          p_purge_claim_id: claim.claimId,
        },
      );
      // Completion performs a second exact-path query. A false response means
      // bytes appeared after the claim, so release the lease and retry later.
      if (completeError || completed !== true) {
        throw completeError ?? new Error("purge_claim_incomplete");
      }
      purged += 1;
    } catch {
      failed += 1;
      await admin.rpc(options.releaseRpc, {
        [options.idArgument]: claim.entityId,
        p_purge_claim_id: claim.claimId,
      });
    }
  }

  return { claimed: claims.length, purged, failed };
}

function parsePurgeClaim(
  value: unknown,
  idColumn: string,
): PurgeClaim | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row[idColumn] !== "string" ||
    !Array.isArray(row.object_names) ||
    !row.object_names.every(
      (name) => typeof name === "string" && name.length > 0,
    ) ||
    typeof row.purge_claim_id !== "string"
  ) {
    return null;
  }
  return {
    entityId: row[idColumn],
    objectNames: [...new Set(row.object_names)],
    claimId: row.purge_claim_id,
  };
}
