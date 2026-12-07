import "server-only";

import type { AiJobRecord } from "./ai-job-repository";

export const DEFAULT_AI_JOB_LEASE_SECONDS = 300;

export type ReusedAiJobAction =
  | "complete"
  | "in_progress"
  | "claimable"
  | "exhausted";

/**
 * Classifies an existing reusable AI job (#626) so stuck `queued`, due
 * `retrying`, and expired-lease `running` jobs can be recovered instead of
 * permanently blocking retries.
 */
export function evaluateReusedAiJob(
  job: Pick<
    AiJobRecord,
    "status" | "attempts" | "maxAttempts" | "runAfter" | "lockedAt"
  >,
  now = new Date(),
  leaseSeconds = DEFAULT_AI_JOB_LEASE_SECONDS,
): ReusedAiJobAction {
  if (job.status === "succeeded") return "complete";

  const nowMs = now.getTime();
  const leaseMs = Math.max(60, leaseSeconds) * 1000;
  const runAfterMs = parseTimestampMs(job.runAfter);
  const lockedAtMs = parseTimestampMs(job.lockedAt);
  const isDue = runAfterMs === null || runAfterMs <= nowMs;
  const lockExpired = lockedAtMs !== null && nowMs - lockedAtMs >= leaseMs;
  const unlockedOrExpired = lockedAtMs === null || lockExpired;

  let stuck = false;
  if (job.status === "queued" || job.status === "retrying") {
    stuck = isDue && unlockedOrExpired;
  } else if (job.status === "running") {
    // Same rule as walkthru.claim_ai_job: a running row with no lock time can
    // be reclaimed.
    stuck = unlockedOrExpired;
  }

  if (!stuck) return "in_progress";

  const attempts = Number.isFinite(job.attempts) ? job.attempts : 0;
  const maxAttempts =
    Number.isFinite(job.maxAttempts) && job.maxAttempts > 0
      ? job.maxAttempts
      : 3;
  if (attempts >= maxAttempts) return "exhausted";

  return "claimable";
}

type UpdateCapableSupabase = {
  from?: (table: string) => {
    update?: (patch: Record<string, unknown>) => {
      eq?: (col: string, val: unknown) => unknown;
    };
  };
};

/**
 * Best-effort terminal transition when a stuck job has exhausted its attempt
 * budget so the user can start a fresh retry instead of staying blocked.
 */
export async function markExhaustedAiJobFailed(
  supabase: unknown,
  job: Pick<AiJobRecord, "id" | "ownerId"> &
    Partial<Pick<AiJobRecord, "status" | "attempts" | "lockedAt">>,
): Promise<void> {
  const client = supabase as UpdateCapableSupabase | null | undefined;
  const table = client?.from?.("ai_jobs");
  if (!table || typeof table.update !== "function") return;
  try {
    let query: unknown = table.update({
      status: "failed",
      locked_at: null,
      locked_by: null,
      completed_at: new Date().toISOString(),
      error_code: "unknown",
      error_message: "The job failed. Retry or contact support if it continues.",
    });
    const applyEq = (col: string, val: unknown) => {
      if (query && typeof (query as { eq?: unknown }).eq === "function") {
        query = (query as { eq: (c: string, v: unknown) => unknown }).eq(col, val);
      }
    };
    applyEq("id", job.id);
    applyEq("owner_id", job.ownerId);
    if (job.status !== undefined) applyEq("status", job.status);
    if (job.attempts !== undefined) applyEq("attempts", job.attempts);
    // Fence on the lock time this caller read: a worker that renewed its
    // lease since then moved locked_at, so the update matches no row.
    if (job.lockedAt !== undefined) {
      if (job.lockedAt === null) {
        if (query && typeof (query as { is?: unknown }).is === "function") {
          query = (query as { is: (c: string, v: null) => unknown }).is("locked_at", null);
        }
      } else {
        applyEq("locked_at", job.lockedAt);
      }
    }
    if (query) {
      await (query as PromiseLike<unknown>);
    }
  } catch {
    // Best-effort cleanup only.
  }
}

function parseTimestampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
