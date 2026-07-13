import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

type CleanupResult = {
  data: unknown;
  error: unknown;
};

type NodeStorageCleanupSupabase = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<CleanupResult>;
  storage: {
    from: (bucket: string) => {
      remove: (paths: string[]) => Promise<CleanupResult>;
    };
  };
};

type CleanupJob = {
  id: string;
  bucket_id: string;
  storage_path: string;
};

export type ProcessNodeStorageCleanupJobsInput = {
  workerId: string;
  jobIds?: string[];
  limit?: number;
  supabase?: NodeStorageCleanupSupabase;
};

export type ProcessNodeStorageCleanupJobsResult =
  | {
      ok: true;
      claimed: number;
      completed: number;
      retried: number;
    }
  | {
      ok: false;
      claimed: number;
      completed: number;
      retried: number;
      reason: "Cleanup jobs unavailable.";
    };

export async function processNodeStorageCleanupJobs(
  input: ProcessNodeStorageCleanupJobsInput,
): Promise<ProcessNodeStorageCleanupJobsResult> {
  let supabase = input.supabase;
  if (!supabase) {
    try {
      supabase =
        createSupabaseAdminClient() as unknown as NodeStorageCleanupSupabase;
    } catch {
      return cleanupUnavailable();
    }
  }
  const workerId = input.workerId.trim();
  if (!workerId) return cleanupUnavailable();

  let claimedResult: CleanupResult;
  try {
    claimedResult = await supabase.rpc(
      "claim_node_storage_cleanup_jobs",
      {
        p_worker_id: workerId,
        p_job_ids: input.jobIds ?? null,
        p_limit: input.limit ?? 50,
        p_lease_seconds: 300,
      },
    );
  } catch {
    return cleanupUnavailable();
  }
  if (claimedResult.error) return cleanupUnavailable();

  const jobs = parseCleanupJobs(claimedResult.data);
  if (!jobs) return cleanupUnavailable();

  let completed = 0;
  let retried = 0;
  const jobsByBucket = new Map<string, CleanupJob[]>();
  for (const job of jobs) {
    const bucketJobs = jobsByBucket.get(job.bucket_id) ?? [];
    bucketJobs.push(job);
    jobsByBucket.set(job.bucket_id, bucketJobs);
  }

  for (const [bucket, bucketJobs] of jobsByBucket) {
    const jobIds = bucketJobs.map((job) => job.id);
    const paths = [...new Set(bucketJobs.map((job) => job.storage_path))];
    let storageResult: CleanupResult;
    try {
      storageResult = await supabase.storage.from(bucket).remove(paths);
    } catch {
      storageResult = { data: null, error: true };
    }

    if (storageResult.error) {
      const retriedJobIds = await retryJobs({
        supabase,
        workerId,
        jobIds,
        errorCode: "storage_delete_failed",
      });
      if (!retriedJobIds || retriedJobIds.length !== jobIds.length) {
        return cleanupUnavailable(jobs.length, completed, retried);
      }
      retried += retriedJobIds.length;
      continue;
    }

    let completeResult: CleanupResult;
    try {
      completeResult = await supabase.rpc(
        "complete_node_storage_cleanup_jobs",
        { p_job_ids: jobIds, p_worker_id: workerId },
      );
    } catch {
      completeResult = { data: null, error: true };
    }
    const completedJobIds = completeResult.error
      ? null
      : parseAcknowledgedJobIds(completeResult.data, jobIds);
    if (completedJobIds) {
      completed += completedJobIds.length;
      const completedSet = new Set(completedJobIds);
      const missingJobIds = jobIds.filter((id) => !completedSet.has(id));
      if (missingJobIds.length === 0) continue;

      const retriedJobIds = await retryJobs({
        supabase,
        workerId,
        jobIds: missingJobIds,
        errorCode: "storage_cleanup_ack_failed",
      });
      if (!retriedJobIds || retriedJobIds.length !== missingJobIds.length) {
        return cleanupUnavailable(jobs.length, completed, retried);
      }
      retried += retriedJobIds.length;
      continue;
    }

    // A deleted Storage object can safely be retried. Returning the lease to
    // the queue is preferable to losing the durable acknowledgement.
    const retriedJobIds = await retryJobs({
      supabase,
      workerId,
      jobIds,
      errorCode: "storage_cleanup_ack_failed",
    });
    if (!retriedJobIds || retriedJobIds.length !== jobIds.length) {
      return cleanupUnavailable(jobs.length, completed, retried);
    }
    retried += retriedJobIds.length;
  }

  return {
    ok: true,
    claimed: jobs.length,
    completed,
    retried,
  };
}

function parseCleanupJobs(data: unknown): CleanupJob[] | null {
  if (!Array.isArray(data)) return null;

  const jobs: CleanupJob[] = [];
  for (const row of data) {
    if (!isRecord(row)) return null;
    if (
      typeof row.id !== "string" ||
      typeof row.bucket_id !== "string" ||
      typeof row.storage_path !== "string" ||
      !row.id ||
      !row.bucket_id ||
      !row.storage_path
    ) {
      return null;
    }
    jobs.push({
      id: row.id,
      bucket_id: row.bucket_id,
      storage_path: row.storage_path,
    });
  }
  return jobs;
}

function parseAcknowledgedJobIds(
  data: unknown,
  expectedJobIds: string[],
): string[] | null {
  if (!Array.isArray(data)) return null;

  const expected = new Set(expectedJobIds);
  const acknowledged = new Set<string>();
  for (const row of data) {
    if (!isRecord(row) || typeof row.job_id !== "string") return null;
    if (!expected.has(row.job_id) || acknowledged.has(row.job_id)) return null;
    acknowledged.add(row.job_id);
  }
  return [...acknowledged];
}

async function retryJobs(input: {
  supabase: NodeStorageCleanupSupabase;
  workerId: string;
  jobIds: string[];
  errorCode: "storage_delete_failed" | "storage_cleanup_ack_failed";
}) {
  try {
    const result = await input.supabase.rpc(
      "retry_node_storage_cleanup_jobs",
      {
        p_error_code: input.errorCode,
        p_job_ids: input.jobIds,
        p_worker_id: input.workerId,
      },
    );
    if (result.error) return null;
    return parseAcknowledgedJobIds(result.data, input.jobIds);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function cleanupUnavailable(
  claimed = 0,
  completed = 0,
  retried = 0,
): ProcessNodeStorageCleanupJobsResult {
  return {
    ok: false,
    claimed,
    completed,
    retried,
    reason: "Cleanup jobs unavailable.",
  };
}
