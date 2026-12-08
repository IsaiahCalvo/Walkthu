import {
  planConfigFor,
  type AccountPlan,
} from "@/lib/account-plan";

export type StorageQuotaClient = {
  rpc: (
    fn: "get_walkthrough_storage_usage_bytes",
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type StorageQuotaResult =
  | { ok: true; usedBytes: number; limitBytes: number | null }
  | { ok: false; reason: string };

export async function assertWalkthroughStorageAvailable(input: {
  supabase: StorageQuotaClient;
  plan: AccountPlan;
  additionalBytes: number;
}): Promise<StorageQuotaResult> {
  const storageGb = planConfigFor(input.plan ?? "free").storageGb;
  if (storageGb === null) {
    return { ok: true, usedBytes: 0, limitBytes: null };
  }

  const { data, error } = await input.supabase.rpc(
    "get_walkthrough_storage_usage_bytes",
  );
  if (error) return { ok: false, reason: error.message };

  const usedBytes = parseUsageBytes(data);
  const limitBytes = storageGb * 1024 * 1024 * 1024;
  if (usedBytes + Math.max(0, input.additionalBytes) > limitBytes) {
    return {
      ok: false,
      reason: `This upload would exceed the ${storageGb} GB storage limit for your plan.`,
    };
  }

  return { ok: true, usedBytes, limitBytes };
}

export function parseUsageBytes(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.trunc(value));
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
  }
  if (Array.isArray(value)) return parseUsageBytes(value[0]);
  if (value && typeof value === "object" && "total_bytes" in value) {
    return parseUsageBytes((value as { total_bytes: unknown }).total_bytes);
  }
  return 0;
}

// The plan-limit refusal is the one quota answer meant for the person. Any
// other failure carries raw database text (sometimes "", from a HEAD count),
// which callers swap for a plain message (Walkthu #929).
export function isStorageLimitReason(reason: string): boolean {
  return /^This upload would exceed the \d+(\.\d+)? GB storage limit for your plan\.$/.test(reason);
}
