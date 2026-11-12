import "server-only";

import {
  type R2Config,
  deleteObject,
  putBucketCors,
  r2KeyForStoragePath,
} from "./r2-client";

// Removes the R2 copies of walkthrough-assets objects that were deleted or
// moved (a trigger on storage.objects queues them in r2_object_deletes), and
// re-applies the bucket's CORS rule so a bucket made or changed by hand heals
// by the next run. Off when R2 is not configured. Failures are counted, never
// thrown.

export const R2_SWEEP_LIMIT = 500;

type QueryResult<T> = PromiseLike<{ data: T | null; error: unknown }>;

export type R2SweepClient = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (fn: "r2_reserve", args: { p_class_a: number; p_class_b: number }) => QueryResult<boolean>;
};

export type R2SweepSummary = {
  enabled: boolean;
  found: number;
  removed: number;
  failed: number;
  cors: string;
};

export async function sweepR2Copies(
  supabase: R2SweepClient,
  config: R2Config | null,
  {
    limit = R2_SWEEP_LIMIT,
    remove = deleteObject,
    putCors = putBucketCors,
  }: {
    limit?: number;
    remove?: (config: R2Config, key: string) => Promise<void>;
    putCors?: (config: R2Config) => Promise<void>;
  } = {},
): Promise<R2SweepSummary> {
  const summary: R2SweepSummary = {
    enabled: Boolean(config),
    found: 0,
    removed: 0,
    failed: 0,
    cors: "off",
  };
  if (!config) return summary;

  summary.cors = await ensureCors(supabase, config, putCors);

  const { data, error } = await supabase
    .from("r2_object_deletes")
    .select("path, queued_at")
    .order("queued_at", { ascending: true })
    .limit(limit);
  if (error) {
    summary.failed += 1;
    return summary;
  }
  const rows = (data ?? []) as { path: string; queued_at: string }[];
  summary.found = rows.length;

  for (const row of rows) {
    try {
      // Deletes are free in R2, so they need no reservation.
      await remove(config, r2KeyForStoragePath(row.path));
    } catch {
      summary.failed += 1;
      continue;
    }
    // The copy is gone, so its bytes leave the free-tier ledger. A path that
    // came back to life is simply copied again on its next read.
    await supabase.from("r2_object_copies").delete().eq("path", row.path);
    const { error: clearError } = await supabase
      .from("r2_object_deletes")
      .delete()
      .eq("path", row.path)
      .eq("queued_at", row.queued_at);
    if (clearError) {
      summary.failed += 1;
      continue;
    }
    summary.removed += 1;
  }
  return summary;
}

async function ensureCors(
  supabase: R2SweepClient,
  config: R2Config,
  putCors: (config: R2Config) => Promise<void>,
) {
  try {
    const { data, error } = await supabase.rpc("r2_reserve", {
      p_class_a: 1,
      p_class_b: 0,
    });
    if (error) return "reserve_failed";
    if (data !== true) return "over_budget";
    await putCors(config);
    return "set";
  } catch {
    return "failed";
  }
}
