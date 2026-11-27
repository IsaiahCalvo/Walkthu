import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
type PurgeResult = { claimed: number; purged: number; failed: number };

export function purgeExistingFloorUploadObjects(
  admin: AdminClient,
  limit = 25,
): Promise<PurgeResult> {
  return purgeQueuedObjects(admin, {
    claimRpc: "claim_existing_floor_upload_cleanup_batch",
    completeRpc: "complete_existing_floor_upload_cleanup",
    failRpc: "fail_existing_floor_upload_cleanup",
    limit,
  });
}

export function purgePdfPreviewObjects(
  admin: AdminClient,
  limit = 25,
): Promise<PurgeResult> {
  return purgeQueuedObjects(admin, {
    claimRpc: "claim_pdf_preview_object_cleanup_batch",
    completeRpc: "complete_pdf_preview_object_cleanup",
    failRpc: "fail_pdf_preview_object_cleanup",
    limit,
  });
}

async function purgeQueuedObjects(
  admin: AdminClient,
  options: {
    claimRpc: string;
    completeRpc: string;
    failRpc: string;
    limit: number;
  },
): Promise<PurgeResult> {
  const rpc = admin.rpc.bind(admin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  const { data, error } = await rpc(options.claimRpc, {
    p_limit: options.limit,
  });
  if (error) return { claimed: 0, purged: 0, failed: 1 };

  const jobs = (Array.isArray(data) ? data : [])
    .map(parseCleanupJob)
    .filter((job): job is CleanupJob => job !== null);
  let purged = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const { error: removeError } = await admin.storage
        .from("walkthrough-assets")
        .remove(job.objectNames);
      if (removeError) throw removeError;
      const { data: completed, error: completeError } = await rpc(
        options.completeRpc,
        { p_cleanup_id: job.cleanupId, p_claim_id: job.claimId },
      );
      if (completeError || completed !== true) {
        throw completeError ?? new Error("cleanup_completion_failed");
      }
      purged += 1;
    } catch {
      await rpc(options.failRpc, {
        p_cleanup_id: job.cleanupId,
        p_claim_id: job.claimId,
      }).catch(() => {});
      failed += 1;
    }
  }

  return { claimed: jobs.length, purged, failed };
}

type CleanupJob = {
  cleanupId: string;
  claimId: string;
  objectNames: string[];
};

function parseCleanupJob(value: unknown): CleanupJob | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.cleanup_id !== "string" ||
    typeof row.claim_id !== "string" ||
    !Array.isArray(row.object_names) ||
    !row.object_names.every(
      (path) => typeof path === "string" && path.length > 0,
    )
  ) {
    return null;
  }
  return {
    cleanupId: row.cleanup_id,
    claimId: row.claim_id,
    objectNames: [...new Set(row.object_names)],
  };
}
