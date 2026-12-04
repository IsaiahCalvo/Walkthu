import "server-only";

import type { AiJobRecord } from "./ai-job-repository";

// Same list as AI_JOB_REUSABLE_STATUSES in ai-job-repository; kept here so this
// lookup doesn't pull the repository into callers that mock it.
const REUSABLE_STATUSES = ["queued", "running", "retrying", "succeeded"] as const;

/**
 * Finds the transcription job a request would reuse (same recording version
 * and output kind), so its owner's plan can be checked before any quota is
 * reserved (#630). Read-only and best effort: on any error it returns null
 * and the enqueue path still detects the reuse.
 */
export async function findReusableTranscriptionJob(
  supabase: unknown,
  input: {
    walkthroughId: string;
    sourceTable: string;
    sourceId: string;
    sourceHash: string;
    targetKind: string;
    ownerId?: string;
  },
): Promise<Pick<AiJobRecord, "id" | "ownerId" | "metadata"> | null> {
  try {
    const client = supabase as {
      from?: (table: string) => unknown;
    } | null;
    if (typeof client?.from !== "function") return null;
    type Query = {
      select: (columns: string) => Query;
      eq: (column: string, value: unknown) => Query;
      in: (column: string, values: readonly string[]) => Query;
      order: (column: string, options: { ascending: boolean }) => Query;
      limit: (count: number) => Query;
      maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const query = (client.from("ai_jobs") as Query).select("id, owner_id, metadata");
    if (input.ownerId) query.eq("owner_id", input.ownerId);
    const { data, error } = await query
      .eq("walkthrough_id", input.walkthroughId)
      .eq("surface", "transcription")
      .eq("source_table", input.sourceTable)
      .eq("source_id", input.sourceId)
      .eq("source_hash", input.sourceHash)
      .eq("target_kind", input.targetKind)
      .in("status", REUSABLE_STATUSES)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data || typeof data !== "object") return null;
    const row = data as {
      id?: unknown;
      owner_id?: unknown;
      metadata?: unknown;
    };
    if (typeof row.id !== "string" || typeof row.owner_id !== "string") return null;
    return {
      id: row.id,
      ownerId: row.owner_id,
      metadata:
        row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {},
    };
  } catch {
    return null;
  }
}
