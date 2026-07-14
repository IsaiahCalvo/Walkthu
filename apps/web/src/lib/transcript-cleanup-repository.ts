import type { TranscriptCleanupRule } from "./transcript-cleanup";

type TranscriptCleanupRuleRow = {
  id: string;
  source_text: string;
  replacement_text: string;
  scope: "personal" | "organization";
  priority: number;
};

type TranscriptCleanupRuleRpc = {
  rpc: (
    functionName: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export async function loadEffectiveTranscriptCleanupRules(input: {
  supabase: TranscriptCleanupRuleRpc;
  actorId: string;
  organizationId: string | null;
}): Promise<
  | { ok: true; rules: TranscriptCleanupRule[] }
  | { ok: false; reason: string }
> {
  const { data, error } = await input.supabase.rpc(
    "effective_transcript_cleanup_rules",
    {
      p_actor_id: input.actorId,
      p_organization_id: input.organizationId,
    },
  );
  if (error || !Array.isArray(data) || !data.every(isRuleRow)) {
    return {
      ok: false,
      reason: "Transcript corrections are temporarily unavailable.",
    };
  }
  return {
    ok: true,
    rules: data.map((row) => ({
      id: row.id,
      sourceText: row.source_text,
      replacementText: row.replacement_text,
      source: row.scope,
      priority: row.priority,
    })),
  };
}

function isRuleRow(value: unknown): value is TranscriptCleanupRuleRow {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    row.id.length > 0 &&
    typeof row.source_text === "string" &&
    typeof row.replacement_text === "string" &&
    (row.scope === "personal" || row.scope === "organization") &&
    Number.isSafeInteger(row.priority)
  );
}
