import {
  storageGbFor,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";
import { dbErrorReason } from "@/lib/db-error-reason";

export type StorageQuotaClient = {
  rpc: (
    fn: "get_walkthrough_storage_usage_bytes",
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type StorageQuotaResult =
  | { ok: true; usedBytes: number; limitBytes: number | null }
  /** `error` is there when the check itself failed; `reason` is always for a person. */
  | { ok: false; reason: string; error?: { message: string } };

export async function assertWalkthroughStorageAvailable(input: {
  supabase: StorageQuotaClient;
  plan: AccountPlan;
  billingPlanId?: BillingPlanId;
  additionalBytes: number;
}): Promise<StorageQuotaResult> {
  const storageGb = storageGbFor(input.plan ?? "free", input.billingPlanId);
  if (storageGb === null) {
    return { ok: true, usedBytes: 0, limitBytes: null };
  }

  const { data, error } = await input.supabase.rpc(
    "get_walkthrough_storage_usage_bytes",
  );
  if (error) {
    return {
      ok: false,
      reason: dbErrorReason(error, "Couldn’t check your storage. Try again."),
      error,
    };
  }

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
