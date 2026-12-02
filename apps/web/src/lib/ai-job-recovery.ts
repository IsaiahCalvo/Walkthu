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
    stuck = lockExpired;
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
  job: Pick<AiJobRecord, "id" | "ownerId">,
): Promise<void> {
  const client = supabase as UpdateCapableSupabase | null | undefined;
  const table = client?.from?.("ai_jobs");
  if (!table || typeof table.update !== "function") return;
  try {
    const query = table.update({
      status: "failed",
      locked_at: null,
      locked_by: null,
      completed_at: new Date().toISOString(),
      error_code: "unknown",
      error_message: "The job failed. Retry or contact support if it continues.",
    }) as {
      eq?: (col: string, val: unknown) => unknown;
    };
    const filtered = query.eq?.("id", job.id) as
      | PromiseLike<unknown>
      | { eq?: (col: string, val: unknown) => PromiseLike<unknown> }
      | undefined;
    if (filtered && typeof (filtered as { eq?: unknown }).eq === "function") {
      await (filtered as { eq: (c: string, v: unknown) => PromiseLike<unknown> }).eq(
        "owner_id",
        job.ownerId,
      );
    } else if (filtered) {
      await filtered;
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
