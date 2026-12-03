import "server-only";

import {
  AI_JOB_SURFACES,
  getAiJobPresentation,
  normalizeProviderFailure,
  type AiJobPresentation,
  type AiJobStatus,
  type AiJobSurface,
} from "./ai-job-lifecycle";
import {
  DEFAULT_AI_JOB_LEASE_SECONDS,
  evaluateReusedAiJob,
} from "./ai-job-recovery";

const AI_JOB_STATUS_SELECT = [
  "id",
  "walkthrough_id",
  "surface",
  "status",
  "source_table",
  "source_id",
  "target_table",
  "target_id",
  "target_kind",
  "provider_name",
  "provider_model",
  "provider_profile",
  "attempts",
  "max_attempts",
  "run_after",
  "locked_at",
  "started_at",
  "completed_at",
  "canceled_at",
  "error_code",
  "error_message",
  "result",
  "created_at",
  "updated_at",
].join(",");

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 25;

type SupabaseLike = {
  from: (table: string) => {
    select: (columns: string) => unknown;
  };
};

export type AiJobReadModelItem = {
  id: string;
  walkthroughId: string;
  surface: AiJobSurface;
  status: AiJobStatus;
  source: {
    table: string;
    id: string;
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
  };
  attempts: number;
  maxAttempts: number;
  runAfter: string;
  lockedAt?: string | null;
  startedAt: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  createdAt: string;
  updatedAt: string;
  error: {
    code: string;
    message: string;
  } | null;
  resultIds: {
    rawTranscriptId?: string;
    cleanedTranscriptId?: string;
    transcriptId?: string;
    transcriptInsightId?: string;
    meetingNotesId?: string;
    ttsAssetId?: string;
  };
  /** True when a queued, due retrying, or expired-lease running job can be retried from the UI. */
  isRecoverable?: boolean;
  presentation: AiJobPresentation;
};

export type LoadAiJobsForWalkthroughInput = {
  supabase: SupabaseLike;
  walkthroughId: string;
  surface?: AiJobSurface | null;
  sourceTable?: string | null;
  sourceId?: string | null;
  limit?: number | null;
};

export type LoadAiJobsForWalkthroughResult =
  | { ok: true; jobs: AiJobReadModelItem[] }
  | { ok: false; reason: string };

export type ParseAiJobSearchParamsResult =
  | {
      ok: true;
      surface: AiJobSurface | null;
      sourceTable: string | null;
      sourceId: string | null;
      limit: number;
    }
  | { ok: false; error: string; status: number };

export async function loadAiJobsForWalkthrough(
  input: LoadAiJobsForWalkthroughInput,
): Promise<LoadAiJobsForWalkthroughResult> {
  const limit = clampLimit(input.limit);
  let query = input.supabase
    .from("ai_jobs")
    .select(AI_JOB_STATUS_SELECT) as AiJobQueryBuilder;

  query = query.eq("walkthrough_id", input.walkthroughId);
  if (input.surface) query = query.eq("surface", input.surface);
  if (input.sourceTable) query = query.eq("source_table", input.sourceTable);
  if (input.sourceId) query = query.eq("source_id", input.sourceId);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { ok: false, reason: getErrorMessage(error) };
  }

  return {
    ok: true,
    jobs: (data ?? []).map((row) => mapAiJobStatusRow(row)),
  };
}

export function parseAiJobSearchParams(
  searchParams: URLSearchParams,
): ParseAiJobSearchParamsResult {
  const surfaceParam = normalizeSearchParam(searchParams.get("surface"));
  const sourceTable = normalizeSearchParam(searchParams.get("sourceTable"));
  const sourceId = normalizeSearchParam(searchParams.get("sourceId"));
  const limitParam = normalizeSearchParam(searchParams.get("limit"));

  if (surfaceParam && !isAiJobSurface(surfaceParam)) {
    return { ok: false, error: "Invalid surface", status: 400 };
  }

  if (sourceTable && !/^[a-z][a-z0-9_]*$/.test(sourceTable)) {
    return { ok: false, error: "Invalid sourceTable", status: 400 };
  }

  const limit = limitParam ? Number(limitParam) : DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return { ok: false, error: "Invalid limit", status: 400 };
  }

  return {
    ok: true,
    surface: surfaceParam ? (surfaceParam as AiJobSurface) : null,
    sourceTable,
    sourceId,
    limit,
  };
}

export function mapAiJobStatusRow(
  row: AiJobStatusRow,
  now = new Date(),
): AiJobReadModelItem {
  const error = safeAiJobError(row);
  const outputFreshness = hasResultIds(row.result) ? "current" : "missing";
  const presentation = getAiJobPresentation({
    surface: row.surface,
    job: {
      status: row.status,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      errorCode: error?.code ?? null,
    },
    outputFreshness,
  });
  const lockedAt = row.locked_at ?? null;
  const isRecoverable = presentation.isActive
    ? (() => {
        const recovery = evaluateReusedAiJob(
          {
            status: row.status,
            attempts: row.attempts,
            maxAttempts: row.max_attempts,
            runAfter: row.run_after,
            lockedAt,
          },
          now,
          DEFAULT_AI_JOB_LEASE_SECONDS,
        );
        return recovery === "claimable" || recovery === "exhausted";
      })()
    : false;

  return {
    id: row.id,
    walkthroughId: row.walkthrough_id,
    surface: row.surface,
    status: row.status,
    source: {
      table: row.source_table,
      id: row.source_id,
    },
    target: {
      table: row.target_table,
      id: row.target_id,
      kind: row.target_kind,
    },
    provider: {
      name: safeString(row.provider_name),
      model: safeString(row.provider_model),
      profile: safeString(row.provider_profile),
    },
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAfter: row.run_after,
    lockedAt,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    canceledAt: row.canceled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    error,
    resultIds: safeResultIds(row.result),
    isRecoverable,
    presentation,
  };
}

function safeAiJobError(
  row: Pick<AiJobStatusRow, "status" | "error_code">,
): AiJobReadModelItem["error"] {
  if (row.status !== "failed" && row.status !== "retrying") return null;

  const normalized = normalizeProviderFailure({
    kind: row.error_code ?? "unknown",
  });

  return {
    code: normalized.errorCode,
    message: normalized.errorMessage,
  };
}

function hasResultIds(value: unknown): boolean {
  return Object.keys(safeResultIds(value)).length > 0;
}

function safeResultIds(value: unknown): AiJobReadModelItem["resultIds"] {
  const record = isRecord(value) ? value : {};
  return {
    ...safeIdField(record, "rawTranscriptId"),
    ...safeIdField(record, "cleanedTranscriptId"),
    ...safeIdField(record, "transcriptId"),
    ...safeIdField(record, "transcriptInsightId"),
    ...safeIdField(record, "meetingNotesId"),
    ...safeIdField(record, "ttsAssetId"),
  };
}

function safeIdField(
  record: Record<string, unknown>,
  key: keyof AiJobReadModelItem["resultIds"],
): Partial<AiJobReadModelItem["resultIds"]> {
  const value = record[key];
  if (typeof value !== "string" || !value.trim()) return {};
  return { [key]: value };
}

function safeString(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return null;
  return trimmed;
}

function normalizeSearchParam(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

function isAiJobSurface(value: string): value is AiJobSurface {
  return AI_JOB_SURFACES.includes(value as AiJobSurface);
}

function clampLimit(limit: number | null | undefined): number {
  const value =
    typeof limit === "number" && Number.isInteger(limit) ? limit : DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, value));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (isRecord(error) && typeof error.message === "string") {
    return error.message;
  }
  return "Could not load AI jobs.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

type AiJobQueryBuilder = {
  eq: (column: string, value: unknown) => AiJobQueryBuilder;
  order: (
    column: string,
    options: { ascending: boolean },
  ) => AiJobQueryBuilder;
  limit: (count: number) => Promise<{
    data: AiJobStatusRow[] | null;
    error: unknown | null;
  }>;
};

export type AiJobStatusRow = {
  id: string;
  walkthrough_id: string;
  surface: AiJobSurface;
  status: AiJobStatus;
  source_table: string;
  source_id: string;
  target_table: string | null;
  target_id: string | null;
  target_kind: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_profile: string | null;
  attempts: number;
  max_attempts: number;
  run_after: string;
  locked_at?: string | null;
  started_at: string | null;
  completed_at: string | null;
  canceled_at: string | null;
  error_code: string | null;
  error_message: string | null;
  result: unknown;
  created_at: string;
  updated_at: string;
};
