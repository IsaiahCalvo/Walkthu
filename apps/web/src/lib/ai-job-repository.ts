import "server-only";

import { createHash } from "node:crypto";
import {
  canRetryAiJob,
  normalizeProviderFailure,
  type AiJobStatus,
  type AiJobSurface,
} from "./ai-job-lifecycle";

export const AI_JOB_REUSABLE_STATUSES = [
  "queued",
  "running",
  "retrying",
  "succeeded",
] as const satisfies readonly AiJobStatus[];

const AI_JOB_SELECT = [
  "id",
  "owner_id",
  "organization_id",
  "walkthrough_id",
  "parent_job_id",
  "supersedes_job_id",
  "superseded_by_job_id",
  "surface",
  "status",
  "idempotency_key",
  "source_table",
  "source_id",
  "source_hash",
  "source_revision",
  "source_updated_at",
  "target_table",
  "target_id",
  "target_kind",
  "provider_name",
  "provider_model",
  "provider_profile",
  "provider_request_id",
  "attempts",
  "max_attempts",
  "run_after",
  "locked_at",
  "locked_by",
  "started_at",
  "completed_at",
  "canceled_at",
  "error_code",
  "error_message",
  "metadata",
  "result",
  "created_at",
  "updated_at",
].join(",");

const AI_JOB_ATTEMPT_SELECT = [
  "id",
  "job_id",
  "owner_id",
  "organization_id",
  "walkthrough_id",
  "surface",
  "attempt_number",
  "worker_id",
  "provider_name",
  "provider_model",
  "provider_request_id",
  "status",
  "error_code",
  "error_message",
  "started_at",
  "completed_at",
  "metadata",
  "created_at",
  "updated_at",
].join(",");

type SupabaseLike = {
  from: (table: string) => {
    select: (columns: string) => unknown;
    insert: (row: Record<string, unknown>) => unknown;
    update: (row: Record<string, unknown>) => unknown;
  };
  rpc?: (functionName: string, args: Record<string, unknown>) => unknown;
};

export type AiJobSourceInput = {
  table: string;
  id: string;
  hash?: string | null;
  revision?: string | number | null;
  updatedAt?: string | Date | null;
};

export type AiJobTargetInput = {
  table?: string | null;
  id?: string | null;
  kind?: string | null;
};

export type AiJobProviderInput = {
  name?: string | null;
  model?: string | null;
  profile?: string | null;
  requestId?: string | null;
};

export type BuildAiJobIdempotencyKeyInput = {
  ownerId: string;
  organizationId?: string | null;
  walkthroughId: string;
  surface: AiJobSurface;
  source: AiJobSourceInput;
  target?: AiJobTargetInput | null;
  provider?: AiJobProviderInput | null;
  generationNonce?: string | null;
};

export type EnqueueAiJobInput = BuildAiJobIdempotencyKeyInput & {
  supabase: SupabaseLike;
  idempotencyKey?: string | null;
  parentJobId?: string | null;
  supersedesJobId?: string | null;
  maxAttempts?: number | null;
  runAfter?: string | Date | null;
  metadata?: Record<string, unknown> | null;
};

export type AiJobRecord = {
  id: string;
  ownerId: string;
  organizationId: string | null;
  walkthroughId: string;
  parentJobId: string | null;
  supersedesJobId: string | null;
  supersededByJobId: string | null;
  surface: AiJobSurface;
  status: AiJobStatus;
  idempotencyKey: string;
  source: {
    table: string;
    id: string;
    hash: string | null;
    revision: string | null;
    updatedAt: string | null;
  };
  target: {
    table: string | null;
    id: string | null;
    kind: string | null;
  };
  provider: {
    name: string | null;
    model: string | null;
    profile: string | null;
    requestId: string | null;
  };
  attempts: number;
  maxAttempts: number;
  runAfter: string;
  lockedAt: string | null;
  lockedBy: string | null;
  startedAt: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  metadata: Record<string, unknown>;
  result: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type AiJobAttemptRecord = {
  id: string;
  jobId: string;
  ownerId: string;
  organizationId: string | null;
  walkthroughId: string;
  surface: AiJobSurface;
  attemptNumber: number;
  workerId: string | null;
  provider: {
    name: string | null;
    model: string | null;
    requestId: string | null;
  };
  status: "running" | "succeeded" | "failed";
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type EnqueueAiJobResult =
  | { ok: true; job: AiJobRecord; reused: boolean }
  | { ok: false; reason: string };

export type UpdateAiJobStatusInput = {
  supabase: SupabaseLike;
  jobId: string;
  ownerId: string;
  status: AiJobStatus;
  runAfter?: string | Date | null;
  errorCode?: unknown;
  errorMessage?: unknown;
  providerRequestId?: string | null;
  result?: Record<string, unknown> | null;
  /** Optional lease/attempt fencing filters so reclaimed workers cannot mutate newer attempts. */
  expectedStatus?: AiJobStatus;
  expectedAttempts?: number;
  expectedLockedBy?: string | null;
};

export type UpdateAiJobStatusResult =
  | { ok: true; job: AiJobRecord }
  | { ok: false; reason: string };

export type ClaimAiJobInput = {
  supabase: SupabaseLike;
  workerId: string;
  jobId?: string | null;
  leaseSeconds?: number | null;
};

export type ClaimAiJobResult =
  | { ok: true; job: AiJobRecord; attempt: AiJobAttemptRecord }
  | { ok: false; reason: string };

export type CompleteAiJobAttemptInput = {
  supabase: SupabaseLike;
  job: AiJobRecord;
  attemptId: string;
  ownerId: string;
  providerRequestId?: string | null;
  result?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

export type FailAiJobAttemptInput = {
  supabase: SupabaseLike;
  job: AiJobRecord;
  attemptId: string;
  ownerId: string;
  errorCode: unknown;
  errorMessage: unknown;
  retryRunAfter?: string | Date | null;
  /** False: this failure waits for the person's own Retry, whatever its code. */
  automaticRetry?: false;
  providerRequestId?: string | null;
  /** Optional provider output snapshot retained on retryable failures (#626). */
  result?: Record<string, unknown> | null;
  /** Ignored for failed attempts because attempt rows are client-readable. */
  metadata?: Record<string, unknown> | null;
};

export type FinishAiJobAttemptResult =
  | { ok: true; job: AiJobRecord; attempt: AiJobAttemptRecord }
  | { ok: false; reason: string };

export function buildAiJobIdempotencyKey(
  input: BuildAiJobIdempotencyKeyInput,
): string {
  // Key by walkthrough, surface, source version, target, and provider — NOT
  // ownerId (#628) — so two editors on a shared walkthrough share one job per
  // recording version and output type while owner_id stays on the row.
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        organizationId: input.organizationId ?? null,
        walkthroughId: input.walkthroughId,
        surface: input.surface,
        source: {
          table: input.source.table,
          id: input.source.id,
          hash: input.source.hash ?? null,
          revision: normalizeComparable(input.source.revision),
          updatedAt: normalizeComparable(input.source.updatedAt),
        },
        target: {
          table: input.target?.table ?? null,
          id: input.target?.id ?? null,
          kind: input.target?.kind ?? null,
        },
        provider: {
          name: input.provider?.name ?? null,
          model: input.provider?.model ?? null,
          profile: input.provider?.profile ?? null,
        },
        generationNonce: input.generationNonce ?? null,
      }),
    )
    .digest("hex");

  return `ai:${input.surface}:${hash}`;
}

export async function enqueueAiJob(
  input: EnqueueAiJobInput,
): Promise<EnqueueAiJobResult> {
  const idempotencyKey =
    input.idempotencyKey ?? buildAiJobIdempotencyKey(input);
  const matchBySourceTarget =
    input.surface === "transcription" &&
    !input.idempotencyKey &&
    !input.generationNonce;

  const findExisting = async () => {
    if (matchBySourceTarget) {
      return findReusableAiJobBySourceTarget(input.supabase, {
        walkthroughId: input.walkthroughId,
        surface: input.surface,
        sourceTable: input.source.table,
        sourceId: input.source.id,
        sourceHash: input.source.hash ?? null,
        targetKind: input.target?.kind ?? null,
      });
    }
    return findReusableAiJob(input.supabase, {
      walkthroughId: input.walkthroughId,
      surface: input.surface,
      idempotencyKey,
    });
  };

  const existing = await findExisting();
  if (!existing.ok) return existing;
  if (existing.job) return { ok: true, job: existing.job, reused: true };

  const insert = await insertQueuedAiJob(input, idempotencyKey);
  if (insert.ok) return { ok: true, job: insert.job, reused: false };

  if (!isUniqueViolation(insert.error)) {
    return { ok: false, reason: getErrorMessage(insert.error) };
  }

  const raced = await findExisting();
  if (!raced.ok) return raced;
  if (raced.job) return { ok: true, job: raced.job, reused: true };

  if (!matchBySourceTarget && input.surface === "transcription") {
    const racedBySourceTarget = await findReusableAiJobBySourceTarget(
      input.supabase,
      {
        walkthroughId: input.walkthroughId,
        surface: input.surface,
        sourceTable: input.source.table,
        sourceId: input.source.id,
        sourceHash: input.source.hash ?? null,
        targetKind: input.target?.kind ?? null,
      },
    );
    if (!racedBySourceTarget.ok) return racedBySourceTarget;
    if (racedBySourceTarget.job) {
      return { ok: true, job: racedBySourceTarget.job, reused: true };
    }
  }

  return { ok: false, reason: getErrorMessage(insert.error) };
}

export async function updateAiJobStatus(
  input: UpdateAiJobStatusInput,
): Promise<UpdateAiJobStatusResult> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: input.status,
  };

  if (input.status === "running") {
    patch.started_at = now;
  }

  if (input.status === "retrying") {
    patch.run_after = normalizeComparable(input.runAfter) ?? now;
    patch.locked_at = null;
    patch.locked_by = null;
  }

  if (input.status === "canceled") {
    patch.canceled_at = now;
  }

  if (
    input.status === "succeeded" ||
    input.status === "failed" ||
    input.status === "canceled" ||
    input.status === "superseded"
  ) {
    patch.completed_at = now;
    patch.locked_at = null;
    patch.locked_by = null;
  }

  if (input.status === "failed" || input.status === "retrying") {
    const failure = normalizeAiJobFailureForPersistence(input);
    patch.error_code = failure.errorCode;
    patch.error_message = failure.errorMessage;
  }

  if (input.providerRequestId !== undefined) {
    patch.provider_request_id = input.providerRequestId;
  }

  if (input.result !== undefined) {
    patch.result = input.result;
  }

  let query = (
    input.supabase.from("ai_jobs").update(patch) as UpdateBuilder
  )
    .eq("id", input.jobId)
    .eq("owner_id", input.ownerId);
  if (input.expectedStatus !== undefined) {
    query = query.eq("status", input.expectedStatus);
  }
  if (input.expectedAttempts !== undefined) {
    query = query.eq("attempts", input.expectedAttempts);
  }
  if (input.expectedLockedBy !== undefined && input.expectedLockedBy !== null) {
    query = query.eq("locked_by", input.expectedLockedBy);
  }
  const { data, error } = await query
    .select(AI_JOB_SELECT)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      reason: getErrorMessage(error ?? new Error("AI job not found.")),
    };
  }

  return { ok: true, job: mapAiJobRow(data) };
}

export async function claimAiJob(
  input: ClaimAiJobInput,
): Promise<ClaimAiJobResult> {
  if (!input.workerId.trim()) {
    return { ok: false, reason: "Worker id is required." };
  }

  const rpc = input.supabase.rpc?.("claim_ai_job", {
    p_worker_id: input.workerId,
    p_job_id: input.jobId ?? null,
    p_lease_seconds: Math.max(60, input.leaseSeconds ?? 300),
  }) as ClaimAiJobRpcBuilder | undefined;

  if (!rpc) {
    return { ok: false, reason: "AI job claim RPC is unavailable." };
  }

  const { data, error } = await rpc.maybeSingle();
  if (error) return { ok: false, reason: getErrorMessage(error) };
  if (!data) return { ok: false, reason: "No runnable AI job found." };

  return {
    ok: true,
    job: mapAiJobRow(data.job),
    attempt: mapAiJobAttemptRow(data.attempt),
  };
}

export async function completeAiJobAttempt(
  input: CompleteAiJobAttemptInput,
): Promise<FinishAiJobAttemptResult> {
  const attempt = await updateAiJobAttempt(input.supabase, {
    attemptId: input.attemptId,
    jobId: input.job.id,
    ownerId: input.ownerId,
    status: "succeeded",
    providerRequestId: input.providerRequestId,
    metadata: input.metadata,
  });
  if (!attempt.ok) return attempt;

  const job = await updateAiJobStatus({
    supabase: input.supabase,
    jobId: input.job.id,
    ownerId: input.ownerId,
    status: "succeeded",
    providerRequestId: input.providerRequestId,
    result: input.result,
    expectedStatus: "running",
    expectedAttempts: input.job.attempts,
    ...(input.job.lockedBy ? { expectedLockedBy: input.job.lockedBy } : {}),
  });
  if (!job.ok) return job;

  return { ok: true, job: job.job, attempt: attempt.attempt };
}

export async function failAiJobAttempt(
  input: FailAiJobAttemptInput,
): Promise<FinishAiJobAttemptResult> {
  const failure = normalizeAiJobFailureForPersistence(input);
  // Omitting caller-controlled failure metadata preserves safe claim metadata
  // such as `claimedAt` without storing provider payloads or stack details.
  const attempt = await updateAiJobAttempt(input.supabase, {
    attemptId: input.attemptId,
    jobId: input.job.id,
    ownerId: input.ownerId,
    status: "failed",
    errorCode: failure.errorCode,
    errorMessage: failure.errorMessage,
    providerRequestId: input.providerRequestId,
  });
  if (!attempt.ok) return attempt;

  const retryable = input.automaticRetry !== false && canRetryAiJob(
    {
      status: "retrying",
      attempts: input.job.attempts,
      maxAttempts: input.job.maxAttempts,
      errorCode: failure.errorCode,
    },
    { mode: "automatic" },
  );
  const job = await updateAiJobStatus({
    supabase: input.supabase,
    jobId: input.job.id,
    ownerId: input.ownerId,
    status: retryable ? "retrying" : "failed",
    runAfter: retryable
      ? (normalizeComparable(input.retryRunAfter) ??
        getAiJobRetryRunAfter(input.job))
      : null,
    errorCode: failure.errorCode,
    errorMessage: failure.errorMessage,
    providerRequestId: input.providerRequestId,
    // Keep cached provider output across both retryable and terminal
    // post-provider failures so a retry reuses it without re-calling the provider.
    ...(input.result !== undefined ? { result: input.result } : {}),
    expectedStatus: "running",
    expectedAttempts: input.job.attempts,
    ...(input.job.lockedBy ? { expectedLockedBy: input.job.lockedBy } : {}),
  });
  if (!job.ok) return job;

  return { ok: true, job: job.job, attempt: attempt.attempt };
}

export function getAiJobRetryRunAfter(
  job: Pick<AiJobRecord, "attempts">,
  now = new Date(),
): string {
  const attempt = Math.max(1, job.attempts);
  const delayMs = Math.min(15 * 60 * 1000, 30_000 * 2 ** (attempt - 1));
  return new Date(now.getTime() + delayMs).toISOString();
}

async function findReusableAiJobBySourceTarget(
  supabase: SupabaseLike,
  input: {
    walkthroughId: string;
    surface: AiJobSurface;
    sourceTable: string;
    sourceId: string;
    sourceHash: string | null;
    targetKind: string | null;
  },
): Promise<{ ok: true; job: AiJobRecord | null } | { ok: false; reason: string }> {
  let query = (supabase.from("ai_jobs").select(AI_JOB_SELECT) as QueryBuilder)
    .eq("walkthrough_id", input.walkthroughId)
    .eq("surface", input.surface)
    .eq("source_table", input.sourceTable)
    .eq("source_id", input.sourceId);

  if (input.sourceHash !== null && input.sourceHash !== "") {
    query = query.eq("source_hash", input.sourceHash);
  } else if (typeof query.is === "function") {
    query = query.is("source_hash", null);
  }

  if (input.targetKind !== null && input.targetKind !== "") {
    query = query.eq("target_kind", input.targetKind);
  } else if (typeof query.is === "function") {
    query = query.is("target_kind", null);
  }

  const { data, error } = await query
    .in("status", [...AI_JOB_REUSABLE_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return { ok: false, reason: getErrorMessage(error) };
  return { ok: true, job: data ? mapAiJobRow(data) : null };
}

async function findReusableAiJob(
  supabase: SupabaseLike,
  input: {
    walkthroughId: string;
    surface: AiJobSurface;
    idempotencyKey: string;
  },
): Promise<{ ok: true; job: AiJobRecord | null } | { ok: false; reason: string }> {
  const query = supabase.from("ai_jobs").select(AI_JOB_SELECT) as QueryBuilder;
  const { data, error } = await query
    .eq("walkthrough_id", input.walkthroughId)
    .eq("surface", input.surface)
    .eq("idempotency_key", input.idempotencyKey)
    .in("status", [...AI_JOB_REUSABLE_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return { ok: false, reason: getErrorMessage(error) };
  return { ok: true, job: data ? mapAiJobRow(data) : null };
}

async function insertQueuedAiJob(
  input: EnqueueAiJobInput,
  idempotencyKey: string,
): Promise<{ ok: true; job: AiJobRecord } | { ok: false; error: unknown }> {
  const row = removeUndefined({
    owner_id: input.ownerId,
    organization_id: input.organizationId ?? null,
    walkthrough_id: input.walkthroughId,
    parent_job_id: input.parentJobId ?? null,
    supersedes_job_id: input.supersedesJobId ?? null,
    surface: input.surface,
    status: "queued",
    idempotency_key: idempotencyKey,
    source_table: input.source.table,
    source_id: input.source.id,
    source_hash: input.source.hash ?? null,
    source_revision: normalizeComparable(input.source.revision),
    source_updated_at: normalizeComparable(input.source.updatedAt),
    target_table: input.target?.table ?? null,
    target_id: input.target?.id ?? null,
    target_kind: input.target?.kind ?? null,
    provider_name: input.provider?.name ?? null,
    provider_model: input.provider?.model ?? null,
    provider_profile: input.provider?.profile ?? null,
    provider_request_id: input.provider?.requestId ?? null,
    max_attempts: Math.max(1, input.maxAttempts ?? 3),
    run_after: normalizeComparable(input.runAfter) ?? new Date().toISOString(),
    metadata: input.metadata ?? {},
  });
  const query = input.supabase
    .from("ai_jobs")
    .insert(row) as InsertBuilder;
  const { data, error } = await query.select(AI_JOB_SELECT).single();

  if (error || !data) {
    return { ok: false, error: error ?? new Error("Could not enqueue AI job.") };
  }

  return { ok: true, job: mapAiJobRow(data) };
}

function mapAiJobRow(row: AiJobRow): AiJobRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    organizationId: row.organization_id,
    walkthroughId: row.walkthrough_id,
    parentJobId: row.parent_job_id,
    supersedesJobId: row.supersedes_job_id,
    supersededByJobId: row.superseded_by_job_id,
    surface: row.surface,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    source: {
      table: row.source_table,
      id: row.source_id,
      hash: row.source_hash,
      revision: row.source_revision,
      updatedAt: row.source_updated_at,
    },
    target: {
      table: row.target_table,
      id: row.target_id,
      kind: row.target_kind,
    },
    provider: {
      name: row.provider_name,
      model: row.provider_model,
      profile: row.provider_profile,
      requestId: row.provider_request_id,
    },
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAfter: row.run_after,
    lockedAt: row.locked_at,
    lockedBy: row.locked_by,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    canceledAt: row.canceled_at,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    metadata: isRecord(row.metadata) ? row.metadata : {},
    result: isRecord(row.result) ? row.result : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function updateAiJobAttempt(
  supabase: SupabaseLike,
  input: {
    attemptId: string;
    jobId?: string;
    ownerId: string;
    status: "succeeded" | "failed";
    errorCode?: unknown;
    errorMessage?: unknown;
    providerRequestId?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): Promise<
  | { ok: true; attempt: AiJobAttemptRecord }
  | { ok: false; reason: string }
> {
  const patch: Record<string, unknown> = {
    status: input.status,
    completed_at: new Date().toISOString(),
  };

  if (input.status === "failed") {
    const failure = normalizeAiJobFailureForPersistence(input);
    patch.error_code = failure.errorCode;
    patch.error_message = failure.errorMessage;
  }

  if (input.providerRequestId !== undefined) {
    patch.provider_request_id = input.providerRequestId;
  }

  if (input.metadata !== undefined) {
    patch.metadata = input.metadata ?? {};
  }

  let query = (
    supabase.from("ai_job_attempts").update(patch) as AttemptUpdateBuilder
  )
    .eq("id", input.attemptId)
    .eq("owner_id", input.ownerId)
    .eq("status", "running");
  if (input.jobId) {
    query = query.eq("job_id", input.jobId);
  }
  const { data, error } = await query
    .select(AI_JOB_ATTEMPT_SELECT)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      reason: getErrorMessage(error ?? new Error("AI job attempt not found.")),
    };
  }

  return { ok: true, attempt: mapAiJobAttemptRow(data) };
}

function mapAiJobAttemptRow(row: AiJobAttemptRow): AiJobAttemptRecord {
  return {
    id: row.id,
    jobId: row.job_id,
    ownerId: row.owner_id,
    organizationId: row.organization_id,
    walkthroughId: row.walkthrough_id,
    surface: row.surface,
    attemptNumber: row.attempt_number,
    workerId: row.worker_id,
    provider: {
      name: row.provider_name,
      model: row.provider_model,
      requestId: row.provider_request_id,
    },
    status: row.status,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    metadata: isRecord(row.metadata) ? row.metadata : {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeComparable(
  value: string | number | Date | null | undefined,
): string | null {
  if (value === null || value === undefined || value === "") return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function normalizeAiJobFailureForPersistence(input: {
  errorCode?: unknown;
  errorMessage?: unknown;
}): { errorCode: string; errorMessage: string } {
  // Job and attempt rows are client-readable. Caller text can contain provider
  // payloads, signed URLs, local paths, or stack traces, so it is never stored.
  const normalized = normalizeProviderFailure({
    kind: typeof input.errorCode === "string" ? input.errorCode : "unknown",
  });
  return {
    errorCode: normalized.errorCode,
    errorMessage: normalized.errorMessage,
  };
}

function removeUndefined(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
}

function isUniqueViolation(error: unknown): boolean {
  const record = isRecord(error) ? error : {};
  const code = typeof record.code === "string" ? record.code : "";
  const message = getErrorMessage(error).toLowerCase();
  return code === "23505" || message.includes("duplicate key");
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (isRecord(error) && typeof error.message === "string") {
    return error.message;
  }
  return "Could not enqueue AI job.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

type QueryBuilder = {
  eq: (column: string, value: unknown) => QueryBuilder;
  is?: (column: string, value: unknown) => QueryBuilder;
  in: (column: string, values: unknown[]) => QueryBuilder;
  order: (
    column: string,
    options: { ascending: boolean },
  ) => QueryBuilder;
  limit: (count: number) => QueryBuilder;
  maybeSingle: () => Promise<{ data: AiJobRow | null; error: unknown | null }>;
};

type InsertBuilder = {
  select: (columns: string) => {
    single: () => Promise<{ data: AiJobRow | null; error: unknown | null }>;
  };
};

type UpdateBuilder = {
  eq: (column: string, value: unknown) => UpdateBuilder;
  select: (columns: string) => UpdateBuilder;
  maybeSingle: () => Promise<{ data: AiJobRow | null; error: unknown | null }>;
};

type AttemptUpdateBuilder = {
  eq: (column: string, value: unknown) => AttemptUpdateBuilder;
  select: (columns: string) => AttemptUpdateBuilder;
  maybeSingle: () => Promise<{ data: AiJobAttemptRow | null; error: unknown | null }>;
};

type ClaimAiJobRpcBuilder = {
  maybeSingle: () => Promise<{
    data: ClaimAiJobRpcRow | null;
    error: unknown | null;
  }>;
};

type ClaimAiJobRpcRow = {
  job: AiJobRow;
  attempt: AiJobAttemptRow;
};

type AiJobRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  parent_job_id: string | null;
  supersedes_job_id: string | null;
  superseded_by_job_id: string | null;
  surface: AiJobSurface;
  status: AiJobStatus;
  idempotency_key: string;
  source_table: string;
  source_id: string;
  source_hash: string | null;
  source_revision: string | null;
  source_updated_at: string | null;
  target_table: string | null;
  target_id: string | null;
  target_kind: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_profile: string | null;
  provider_request_id: string | null;
  attempts: number;
  max_attempts: number;
  run_after: string;
  locked_at: string | null;
  locked_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  canceled_at: string | null;
  error_code: string | null;
  error_message: string | null;
  metadata: unknown;
  result: unknown;
  created_at: string;
  updated_at: string;
};

type AiJobAttemptRow = {
  id: string;
  job_id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  surface: AiJobSurface;
  attempt_number: number;
  worker_id: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_request_id: string | null;
  status: "running" | "succeeded" | "failed";
  error_code: string | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  metadata: unknown;
  created_at: string;
  updated_at: string;
};
