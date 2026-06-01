import "server-only";

import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
  type ObservabilityEvent,
  type ObservabilityEventInput,
} from "@/lib/observability";

export const DEFAULT_GENERATED_ASSET_RETENTION = {
  supersededGeneratedFileDays: 30,
  softDeletedGeneratedFileDays: 30,
  orphanedGeneratedPathDays: 30,
  aiJobAttemptMetadataDays: 90,
} as const;

export type GeneratedAssetRetention = typeof DEFAULT_GENERATED_ASSET_RETENTION;

export type GeneratedAssetCleanupInput = {
  supabase: GeneratedAssetCleanupSupabase;
  dryRun?: boolean;
  now?: Date;
  bucket?: string;
  retention?: Partial<GeneratedAssetRetention>;
  emit?: (input: ObservabilityEventInput) => ObservabilityEvent;
};

export type GeneratedAssetCleanupCandidate = {
  table: "transcripts" | "tts_assets";
  rowId: string;
  storagePath: string;
  reason: "superseded_retention" | "soft_deleted_retention";
  cutoff: string;
  timestamp: string;
};

export type GeneratedAssetCleanupFailure = {
  table: GeneratedAssetCleanupCandidate["table"] | "ai_job_attempts";
  rowId?: string;
  storagePath?: string;
  reason: string;
};

export type GeneratedAssetCleanupResult = {
  dryRun: boolean;
  planned: GeneratedAssetCleanupCandidate[];
  deleted: GeneratedAssetCleanupCandidate[];
  failed: GeneratedAssetCleanupFailure[];
  protectedCurrent: number;
  prunedAttemptMetadataIds: string[];
};

type GeneratedAssetRow = {
  id: string;
  storage_path: string | null;
  generation_job_id: string | null;
  is_current: boolean | null;
  stale_at?: string | null;
  superseded_at: string | null;
  deleted_at: string | null;
};

type AiJobAttemptMetadataRow = {
  id: string;
  completed_at: string | null;
  metadata: Record<string, unknown> | null;
};

const GENERATED_ASSET_BUCKET = "walkthrough-assets";

export async function cleanupGeneratedAiAssets(
  input: GeneratedAssetCleanupInput,
): Promise<GeneratedAssetCleanupResult> {
  const dryRun = input.dryRun ?? true;
  const retention = {
    ...DEFAULT_GENERATED_ASSET_RETENTION,
    ...input.retention,
  };
  const now = input.now ?? new Date();
  const emit = input.emit ?? emitObservabilityEvent;
  const planned = await collectGeneratedAssetCandidates({
    supabase: input.supabase,
    now,
    retention,
    emit,
  });
  const result: GeneratedAssetCleanupResult = {
    dryRun,
    planned: planned.candidates,
    deleted: [],
    failed: planned.failed,
    protectedCurrent: planned.protectedCurrent,
    prunedAttemptMetadataIds: [],
  };

  if (!dryRun) {
    const bucket = input.bucket ?? GENERATED_ASSET_BUCKET;
    for (const candidate of result.planned) {
      const { error } = await input.supabase.storage
        .from(bucket)
        .remove([candidate.storagePath]);
      if (error) {
        result.failed.push({
          table: candidate.table,
          rowId: candidate.rowId,
          storagePath: candidate.storagePath,
          reason: getErrorMessage(error),
        });
        emit({
          name: OBSERVABILITY_EVENTS.storageCleanupFailed,
          severity: "warn",
          message: "Generated AI asset storage cleanup failed.",
          context: {
            workflowId: "generated-asset-cleanup",
          },
          metadata: {
            table: candidate.table,
            rowId: candidate.rowId,
            storagePath: candidate.storagePath,
            reason: candidate.reason,
          },
          error,
        });
        continue;
      }
      result.deleted.push(candidate);
    }
  }

  const pruned = await pruneOldAiJobAttemptMetadata({
    supabase: input.supabase,
    cutoff: daysAgo(now, retention.aiJobAttemptMetadataDays),
    dryRun,
    emit,
  });
  result.prunedAttemptMetadataIds = pruned.ids;
  result.failed.push(...pruned.failed);

  return result;
}

async function collectGeneratedAssetCandidates(input: {
  supabase: GeneratedAssetCleanupSupabase;
  now: Date;
  retention: GeneratedAssetRetention;
  emit: (input: ObservabilityEventInput) => ObservabilityEvent;
}): Promise<{
  candidates: GeneratedAssetCleanupCandidate[];
  failed: GeneratedAssetCleanupFailure[];
  protectedCurrent: number;
}> {
  const supersededCutoff = daysAgo(
    input.now,
    input.retention.supersededGeneratedFileDays,
  );
  const deletedCutoff = daysAgo(input.now, input.retention.softDeletedGeneratedFileDays);
  const failures: GeneratedAssetCleanupFailure[] = [];
  let protectedCurrent = 0;
  const candidates = new Map<string, GeneratedAssetCleanupCandidate>();

  for (const table of ["transcripts", "tts_assets"] as const) {
    const rows = await readGeneratedAssetRows(input.supabase, table, input.emit);
    if (!rows.ok) {
      failures.push({ table, reason: rows.reason });
      continue;
    }

    for (const row of rows.rows) {
      const candidate = candidateForRow({
        table,
        row,
        supersededCutoff,
        deletedCutoff,
      });
      if (candidate === "protected_current") {
        protectedCurrent += 1;
        continue;
      }
      if (!candidate) continue;
      candidates.set(`${candidate.table}:${candidate.rowId}:${candidate.storagePath}`, candidate);
    }
  }

  return {
    candidates: [...candidates.values()].sort((left, right) =>
      left.storagePath.localeCompare(right.storagePath),
    ),
    failed: failures,
    protectedCurrent,
  };
}

async function readGeneratedAssetRows(
  supabase: GeneratedAssetCleanupSupabase,
  table: "transcripts" | "tts_assets",
  emit: (input: ObservabilityEventInput) => ObservabilityEvent,
): Promise<{ ok: true; rows: GeneratedAssetRow[] } | { ok: false; reason: string }> {
  const { data, error } = await supabase
    .from(table)
    .select(
      "id,storage_path,generation_job_id,is_current,stale_at,superseded_at,deleted_at",
    )
    .not("generation_job_id", "is", null)
    .not("storage_path", "is", null);
  if (error) {
    emit({
      name: OBSERVABILITY_EVENTS.databaseQueryFailed,
      severity: "error",
      message: "Generated AI asset cleanup query failed.",
      metadata: { table },
      error,
    });
    return { ok: false, reason: getErrorMessage(error) };
  }
  return { ok: true, rows: (data ?? []) as GeneratedAssetRow[] };
}

function candidateForRow(input: {
  table: "transcripts" | "tts_assets";
  row: GeneratedAssetRow;
  supersededCutoff: Date;
  deletedCutoff: Date;
}): GeneratedAssetCleanupCandidate | "protected_current" | null {
  const row = input.row;
  if (!row.generation_job_id || !row.storage_path) return null;
  if (row.is_current && !row.deleted_at && !row.superseded_at) {
    return "protected_current";
  }

  if (row.deleted_at && isAtOrBefore(row.deleted_at, input.deletedCutoff)) {
    return {
      table: input.table,
      rowId: row.id,
      storagePath: row.storage_path,
      reason: "soft_deleted_retention",
      cutoff: input.deletedCutoff.toISOString(),
      timestamp: row.deleted_at,
    };
  }

  if (row.superseded_at && isAtOrBefore(row.superseded_at, input.supersededCutoff)) {
    return {
      table: input.table,
      rowId: row.id,
      storagePath: row.storage_path,
      reason: "superseded_retention",
      cutoff: input.supersededCutoff.toISOString(),
      timestamp: row.superseded_at,
    };
  }

  return null;
}

async function pruneOldAiJobAttemptMetadata(input: {
  supabase: GeneratedAssetCleanupSupabase;
  cutoff: Date;
  dryRun: boolean;
  emit: (input: ObservabilityEventInput) => ObservabilityEvent;
}): Promise<{ ids: string[]; failed: GeneratedAssetCleanupFailure[] }> {
  const { data, error } = await input.supabase
    .from("ai_job_attempts")
    .select("id,completed_at,metadata")
    .not("completed_at", "is", null);
  if (error) {
    input.emit({
      name: OBSERVABILITY_EVENTS.databaseQueryFailed,
      severity: "error",
      message: "AI job attempt metadata cleanup query failed.",
      metadata: { table: "ai_job_attempts" },
      error,
    });
    return {
      ids: [],
      failed: [{ table: "ai_job_attempts", reason: getErrorMessage(error) }],
    };
  }

  const ids = ((data ?? []) as AiJobAttemptMetadataRow[])
    .filter((row) => row.completed_at && isAtOrBefore(row.completed_at, input.cutoff))
    .filter((row) => Object.keys(row.metadata ?? {}).length > 0)
    .map((row) => row.id);
  if (input.dryRun || ids.length === 0) return { ids, failed: [] };

  const update = await input.supabase
    .from("ai_job_attempts")
    .update({ metadata: {} })
    .in("id", ids);
  if (update.error) {
    input.emit({
      name: OBSERVABILITY_EVENTS.databaseQueryFailed,
      severity: "error",
      message: "AI job attempt metadata cleanup update failed.",
      metadata: { table: "ai_job_attempts", count: ids.length },
      error: update.error,
    });
    return {
      ids: [],
      failed: [{ table: "ai_job_attempts", reason: getErrorMessage(update.error) }],
    };
  }

  return { ids, failed: [] };
}

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - Math.max(0, days) * 24 * 60 * 60 * 1000);
}

function isAtOrBefore(value: string, cutoff: Date): boolean {
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time <= cutoff.getTime();
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Cleanup failed.";
}

export type GeneratedAssetCleanupSupabase = {
  from: (table: string) => GeneratedAssetCleanupTableBuilder;
  storage: {
    from: (bucket: string) => {
      remove: (paths: string[]) => Promise<{ error: unknown | null }>;
    };
  };
};

type GeneratedAssetCleanupTableBuilder = {
  select: (columns: string) => GeneratedAssetCleanupQueryBuilder;
  update: (row: Record<string, unknown>) => GeneratedAssetCleanupQueryBuilder;
};

type GeneratedAssetCleanupQueryBuilder =
  PromiseLike<{ data: unknown[] | null; error: unknown | null }> & {
    not: (
      column: string,
      operator: string,
      value: unknown,
    ) => GeneratedAssetCleanupQueryBuilder;
    in: (column: string, values: unknown[]) => GeneratedAssetCleanupQueryBuilder;
  };
