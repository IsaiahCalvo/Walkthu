import "server-only";

type SupabaseLike = {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => PromiseLike<{
      error: unknown | null;
    }>;
  };
};

export type RecordBillingUsageEventInput = {
  supabase: SupabaseLike;
  userId: string;
  organizationId?: string | null;
  feature: string;
  quantity: number;
  unit: string;
  sourceId: string | null;
  sourceTable: string;
  aiJobId?: string | null;
  providerName?: string | null;
  providerModel?: string | null;
  providerProfile?: string | null;
  providerRequestId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type RecordBillingUsageEventResult =
  | { ok: true; inserted: boolean }
  | { ok: false; reason: string };

export async function recordBillingUsageEvent(
  input: RecordBillingUsageEventInput,
): Promise<RecordBillingUsageEventResult> {
  const quantity = Math.max(0, Math.ceil(input.quantity));
  const row = removeUndefined({
    owner_id: input.userId,
    organization_id: input.organizationId ?? undefined,
    feature: input.feature,
    quantity,
    unit: input.unit,
    source_id: input.sourceId,
    source_table: input.sourceTable,
    ai_job_id: input.aiJobId ?? undefined,
    provider_name: safeMetadataString(input.providerName),
    provider_model: safeMetadataString(input.providerModel),
    provider_profile: safeMetadataString(input.providerProfile),
    provider_request_id: safeMetadataString(input.providerRequestId),
    metadata: input.metadata ?? {},
  });

  const { error } = await input.supabase
    .from("billing_usage_events")
    .insert(row);

  if (!error) return { ok: true, inserted: true };
  if (isUniqueViolation(error)) return { ok: true, inserted: false };

  return { ok: false, reason: getErrorMessage(error) };
}

function safeMetadataString(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return undefined;
  return trimmed.length > 160 ? trimmed.slice(0, 160) : trimmed;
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
  return "Could not record billing usage.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
