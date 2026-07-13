import { describe, expect, it, vi } from "vitest";
import { processNodeStorageCleanupJobs } from "./node-storage-cleanup-worker";

describe("processNodeStorageCleanupJobs", () => {
  it("deletes exact claimed paths and completes their durable jobs", async () => {
    const supabase = cleanupSupabase({
      claim: {
        data: [
          cleanupJob("job-1", "owner/walkthrough/media-1.png"),
          cleanupJob("job-2", "owner/walkthrough/media-2.png"),
        ],
        error: null,
      },
    });

    const result = await processNodeStorageCleanupJobs({
      supabase,
      workerId: "worker-1",
      jobIds: ["job-1", "job-2"],
    });

    expect(result).toEqual({
      ok: true,
      claimed: 2,
      completed: 2,
      retried: 0,
    });
    expect(supabase.storageRemove).toHaveBeenCalledWith([
      "owner/walkthrough/media-1.png",
      "owner/walkthrough/media-2.png",
    ]);
    expect(supabase.rpc).toHaveBeenCalledWith(
      "complete_node_storage_cleanup_jobs",
      { p_job_ids: ["job-1", "job-2"], p_worker_id: "worker-1" },
    );
  });

  it("returns failed Storage work to the queue without persisting raw details", async () => {
    const supabase = cleanupSupabase({
      claim: {
        data: [cleanupJob("job-1", "owner/walkthrough/media.png")],
        error: null,
      },
      storage: {
        data: null,
        error: { message: "Bearer secret-token host detail" },
      },
    });

    const result = await processNodeStorageCleanupJobs({
      supabase,
      workerId: "worker-1",
    });

    expect(result).toEqual({
      ok: true,
      claimed: 1,
      completed: 0,
      retried: 1,
    });
    expect(supabase.rpc).toHaveBeenCalledWith(
      "retry_node_storage_cleanup_jobs",
      {
        p_error_code: "storage_delete_failed",
        p_job_ids: ["job-1"],
        p_worker_id: "worker-1",
      },
    );
    expect(JSON.stringify(supabase.rpc.mock.calls)).not.toContain("secret-token");
  });

  it("fails closed when jobs cannot be claimed", async () => {
    const supabase = cleanupSupabase({
      claim: { data: null, error: { message: "raw database detail" } },
    });

    const result = await processNodeStorageCleanupJobs({
      supabase,
      workerId: "worker-1",
    });

    expect(result).toEqual({
      ok: false,
      claimed: 0,
      completed: 0,
      retried: 0,
      reason: "Cleanup jobs unavailable.",
    });
    expect(supabase.storageRemove).not.toHaveBeenCalled();
  });

  it("accounts for partial acknowledgements and retries only the unacknowledged jobs", async () => {
    const supabase = cleanupSupabase({
      claim: {
        data: [
          cleanupJob("job-1", "owner/walkthrough/media-1.png"),
          cleanupJob("job-2", "owner/walkthrough/media-2.png"),
        ],
        error: null,
      },
      complete: {
        data: [{ job_id: "job-1" }],
        error: null,
      },
      retry: {
        data: [{ job_id: "job-2" }],
        error: null,
      },
    });

    const result = await processNodeStorageCleanupJobs({
      supabase,
      workerId: "worker-1",
    });

    expect(result).toEqual({
      ok: true,
      claimed: 2,
      completed: 1,
      retried: 1,
    });
    expect(supabase.rpc).toHaveBeenCalledWith(
      "retry_node_storage_cleanup_jobs",
      {
        p_error_code: "storage_cleanup_ack_failed",
        p_job_ids: ["job-2"],
        p_worker_id: "worker-1",
      },
    );
  });

  it("fails closed instead of claiming retries the database did not acknowledge", async () => {
    const supabase = cleanupSupabase({
      claim: {
        data: [cleanupJob("job-1", "owner/walkthrough/media.png")],
        error: null,
      },
      storage: { data: null, error: { message: "temporary failure" } },
      retry: { data: [], error: null },
    });

    const result = await processNodeStorageCleanupJobs({
      supabase,
      workerId: "worker-1",
    });

    expect(result).toEqual({
      ok: false,
      claimed: 1,
      completed: 0,
      retried: 0,
      reason: "Cleanup jobs unavailable.",
    });
  });
});

type Result = {
  data: unknown;
  error: { message: string } | null;
};

function cleanupJob(id: string, storagePath: string) {
  return {
    id,
    bucket_id: "walkthrough-assets",
    storage_path: storagePath,
  };
}

function cleanupSupabase(input: {
  claim: Result;
  storage?: Result;
  complete?: Result;
  retry?: Result;
}) {
  const rpc = vi.fn(async (name: string): Promise<Result> => {
    if (name === "claim_node_storage_cleanup_jobs") return input.claim;
    if (name === "complete_node_storage_cleanup_jobs") {
      return (
        input.complete ?? {
          data: ((input.claim.data as CleanupJobRow[] | null) ?? []).map(
            (job) => ({ job_id: job.id }),
          ),
          error: null,
        }
      );
    }
    if (name === "retry_node_storage_cleanup_jobs") {
      return (
        input.retry ?? {
          data: ((input.claim.data as CleanupJobRow[] | null) ?? []).map(
            (job) => ({ job_id: job.id }),
          ),
          error: null,
        }
      );
    }
    return { data: null, error: null };
  });
  const storageRemove = vi.fn(
    async (): Promise<Result> =>
      input.storage ?? { data: [], error: null },
  );

  return {
    rpc,
    storage: {
      from: vi.fn(() => ({ remove: storageRemove })),
    },
    storageRemove,
  };
}

type CleanupJobRow = ReturnType<typeof cleanupJob>;
