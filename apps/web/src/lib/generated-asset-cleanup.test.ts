import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GENERATED_ASSET_RETENTION,
  cleanupGeneratedAiAssets,
  type GeneratedAssetCleanupSupabase,
} from "./generated-asset-cleanup";
import { OBSERVABILITY_EVENTS } from "./observability";

describe("cleanupGeneratedAiAssets", () => {
  const now = new Date("2026-05-30T00:00:00.000Z");

  it("plans eligible generated assets without deleting during dry run", async () => {
    const supabase = createCleanupSupabaseMock({
      transcripts: [
        makeAssetRow({
          id: "transcript-old",
          storage_path: "owner/walk/transcripts/old.txt",
          superseded_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
        makeAssetRow({
          id: "transcript-current",
          storage_path: "owner/walk/transcripts/current.txt",
          is_current: true,
        }),
      ],
      attempts: [
        {
          id: "attempt-old",
          completed_at: "2026-01-01T00:00:00.000Z",
          metadata: { provider: "debug" },
        },
      ],
    });

    const result = await cleanupGeneratedAiAssets({
      supabase,
      dryRun: true,
      now,
    });

    expect(result.dryRun).toBe(true);
    expect(result.planned).toEqual([
      expect.objectContaining({
        table: "transcripts",
        rowId: "transcript-old",
        storagePath: "owner/walk/transcripts/old.txt",
        reason: "superseded_retention",
      }),
    ]);
    expect(result.protectedCurrent).toBe(1);
    expect(result.prunedAttemptMetadataIds).toEqual(["attempt-old"]);
    expect(supabase.removedPaths).toEqual([]);
    expect(supabase.updates.ai_job_attempts).toBeUndefined();
  });

  it("deletes eligible transcript and TTS storage paths outside dry run", async () => {
    const supabase = createCleanupSupabaseMock({
      transcripts: [
        makeAssetRow({
          id: "transcript-deleted",
          storage_path: "owner/walk/transcripts/deleted.txt",
          deleted_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
      ],
      tts_assets: [
        makeAssetRow({
          id: "tts-old",
          storage_path: "owner/walk/tts/job/asset.mp3",
          superseded_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
      ],
      attempts: [
        {
          id: "attempt-old",
          completed_at: "2026-01-01T00:00:00.000Z",
          metadata: { provider: "debug" },
        },
      ],
    });

    const result = await cleanupGeneratedAiAssets({
      supabase,
      dryRun: false,
      now,
    });

    expect(result.deleted.map((candidate) => candidate.storagePath).sort()).toEqual([
      "owner/walk/transcripts/deleted.txt",
      "owner/walk/tts/job/asset.mp3",
    ]);
    expect(supabase.removedPaths.sort()).toEqual([
      "owner/walk/transcripts/deleted.txt",
      "owner/walk/tts/job/asset.mp3",
    ]);
    expect(supabase.updates.ai_job_attempts?.[0]).toEqual({ metadata: {} });
    expect(result.prunedAttemptMetadataIds).toEqual(["attempt-old"]);
    expect(result.failed).toEqual([]);
  });

  it("logs partial storage deletion failures and continues", async () => {
    const emit = vi.fn();
    const supabase = createCleanupSupabaseMock({
      transcripts: [
        makeAssetRow({
          id: "transcript-ok",
          storage_path: "owner/walk/transcripts/ok.txt",
          deleted_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
        makeAssetRow({
          id: "transcript-fail",
          storage_path: "owner/walk/transcripts/fail.txt",
          deleted_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
      ],
      removeFailures: new Set(["owner/walk/transcripts/fail.txt"]),
    });

    const result = await cleanupGeneratedAiAssets({
      supabase,
      dryRun: false,
      now,
      emit,
    });

    expect(result.deleted).toEqual([
      expect.objectContaining({ rowId: "transcript-ok" }),
    ]);
    expect(result.failed).toEqual([
      {
        table: "transcripts",
        rowId: "transcript-fail",
        storagePath: "owner/walk/transcripts/fail.txt",
        reason: "remove failed",
      },
    ]);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: OBSERVABILITY_EVENTS.storageCleanupFailed,
        severity: "warn",
      }),
    );
  });

  it("protects current generated outputs even if they appear in a broad query", async () => {
    const supabase = createCleanupSupabaseMock({
      transcripts: [
        makeAssetRow({
          id: "transcript-current",
          storage_path: "owner/walk/transcripts/current.txt",
          is_current: true,
        }),
      ],
    });

    const result = await cleanupGeneratedAiAssets({
      supabase,
      dryRun: false,
      now,
    });

    expect(result.protectedCurrent).toBe(1);
    expect(result.planned).toEqual([]);
    expect(supabase.removedPaths).toEqual([]);
  });

  it("honors retention cutoffs", async () => {
    const supabase = createCleanupSupabaseMock({
      transcripts: [
        makeAssetRow({
          id: "transcript-too-new",
          storage_path: "owner/walk/transcripts/new.txt",
          superseded_at: "2026-05-10T00:00:00.000Z",
          is_current: false,
        }),
        makeAssetRow({
          id: "transcript-old-enough",
          storage_path: "owner/walk/transcripts/old-enough.txt",
          superseded_at: "2026-04-01T00:00:00.000Z",
          is_current: false,
        }),
      ],
    });

    const result = await cleanupGeneratedAiAssets({
      supabase,
      dryRun: true,
      now,
      retention: {
        supersededGeneratedFileDays:
          DEFAULT_GENERATED_ASSET_RETENTION.supersededGeneratedFileDays,
      },
    });

    expect(result.planned).toEqual([
      expect.objectContaining({ rowId: "transcript-old-enough" }),
    ]);
  });
});

function createCleanupSupabaseMock(input: {
  transcripts?: CleanupAssetRow[];
  tts_assets?: CleanupAssetRow[];
  attempts?: CleanupAttemptRow[];
  removeFailures?: Set<string>;
} = {}) {
  const updates: Record<string, Array<Record<string, unknown>>> = {};
  const removedPaths: string[] = [];
  const supabase = {
    updates,
    removedPaths,
    from(table: string) {
      return makeQueryBuilder({
        table,
        updates,
        rows:
          table === "transcripts"
            ? (input.transcripts ?? [])
            : table === "tts_assets"
              ? (input.tts_assets ?? [])
              : (input.attempts ?? []),
      });
    },
    storage: {
      from: vi.fn(() => ({
        remove: vi.fn(async (paths: string[]) => {
          removedPaths.push(...paths);
          const failed = paths.find((path) => input.removeFailures?.has(path));
          return {
            error: failed ? { message: "remove failed" } : null,
          };
        }),
      })),
    },
  };

  return supabase as typeof supabase & GeneratedAssetCleanupSupabase;
}

function makeQueryBuilder(input: {
  table: string;
  updates: Record<string, Array<Record<string, unknown>>>;
  rows: Array<CleanupAssetRow | CleanupAttemptRow>;
}) {
  const builder = {
    select: vi.fn(() => builder),
    update: vi.fn((row: Record<string, unknown>) => {
      input.updates[input.table] ??= [];
      input.updates[input.table]?.push(row);
      return builder;
    }),
    not: vi.fn(() => builder),
    in: vi.fn(() => builder),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data: input.rows, error: null }).then(resolve, reject),
  };
  return builder;
}

function makeAssetRow(overrides: Partial<CleanupAssetRow> = {}): CleanupAssetRow {
  return {
    id: "asset-1",
    storage_path: "owner/walk/generated.txt",
    generation_job_id: "job-1",
    is_current: false,
    superseded_at: null,
    deleted_at: null,
    ...overrides,
  };
}

type CleanupAssetRow = {
  id: string;
  storage_path: string | null;
  generation_job_id: string | null;
  is_current: boolean;
  superseded_at: string | null;
  deleted_at: string | null;
};

type CleanupAttemptRow = {
  id: string;
  completed_at: string | null;
  metadata: Record<string, unknown> | null;
};
