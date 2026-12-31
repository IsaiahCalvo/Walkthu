import "server-only";

import {
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  type BillingPlanId,
} from "./account-plan";
import { dbErrorReason } from "@/lib/db-error-reason";

export type CloudTranscriptionUsageSettlementPayload = {
  organizationId?: string | null;
  sourceId: string | null;
  sourceTable: string;
  providerName?: string | null;
  providerModel?: string | null;
  providerProfile?: string | null;
  providerRequestId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type SettleCloudMinutesResult =
  | { ok: true; usageRecordedInRpc: boolean }
  | { ok: false; reason: string };

export type ReleaseCloudMinutesResult =
  | { ok: true }
  | { ok: false; reason: string };

export type CloudMinutesReservation = {
  ownerId: string;
  reservedSeconds: number;
  reservationId: string | null;
  isSettled(): boolean;
  /** Call only after this request won the claim for aiJobId / attemptId. */
  attachJob(
    aiJobId: string,
    attemptId: string,
  ): Promise<{ ok: boolean; reason?: string }>;
  settle(
    actualSeconds: number,
    aiJobId?: string | null,
    usageEvent?: CloudTranscriptionUsageSettlementPayload,
  ): Promise<SettleCloudMinutesResult>;
  release(): Promise<ReleaseCloudMinutesResult>;
};

export type ReserveCloudMinutesResult =
  | { ok: true; reservation: CloudMinutesReservation | null }
  | { ok: false; reason: string };

type BillingUsageSupabase = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: unknown) => {
        eq: (column: string, value: unknown) => {
          gte: (
            column: string,
            value: unknown,
          ) => PromiseLike<{
            data: Array<{ quantity?: number | null }> | null;
            error: { message?: string } | null;
          }>;
        };
      };
    };
  };
};

type RpcResponse = {
  data: unknown;
  error: { code?: string; message?: string } | null;
};

type AdminRpcSupabase = {
  rpc?: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<RpcResponse> & {
    maybeSingle?: () => PromiseLike<RpcResponse>;
  };
};

type InFlightEntry = {
  seconds: number;
  count: number;
};

// Per-account in-flight reservations keep concurrent requests in the same
// runtime from overspending the monthly plan cap even before the DB RPC
// migration is deployed or when admin RPCs are mocked (#630).
const inFlightByAccountMonth = new Map<string, InFlightEntry>();

function monthKeyFor(userId: string, now: Date): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${userId}:${year}-${month}`;
}

function addInFlight(key: string, seconds: number): () => void {
  const current = inFlightByAccountMonth.get(key) ?? { seconds: 0, count: 0 };
  current.seconds += seconds;
  current.count += 1;
  inFlightByAccountMonth.set(key, current);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const entry = inFlightByAccountMonth.get(key);
    if (!entry) return;
    entry.seconds = Math.max(0, entry.seconds - seconds);
    entry.count = Math.max(0, entry.count - 1);
    if (entry.seconds === 0 && entry.count === 0) {
      inFlightByAccountMonth.delete(key);
    }
  };
}

export function getInFlightReservedCloudSeconds(
  userId: string,
  now = new Date(),
): number {
  return inFlightByAccountMonth.get(monthKeyFor(userId, now))?.seconds ?? 0;
}

function postedThisMonth(supabase: BillingUsageSupabase, userId: string, now: Date) {
  const monthStart = new Date(now.getTime());
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  return supabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", userId)
    .eq("feature", "cloud_transcription")
    .gte("created_at", monthStart.toISOString());
}

/** What is left of the plan's own minutes this month, for the Settings meter.
 * null where the plan has no monthly limit. */
export async function getMonthlyCloudTranscriptionQuota(input: {
  userId: string;
  billingPlanId: BillingPlanId;
  supabase: unknown;
  now?: Date;
}): Promise<{ ok: true; limitSeconds: number; availableSeconds: number } | { ok: false } | null> {
  const limitSeconds = cloudTranscriptionLimitSecondsForBillingPlan(input.billingPlanId);
  if (limitSeconds === null) return null;
  const now = input.now ?? new Date();
  const { data, error } = await postedThisMonth(input.supabase as BillingUsageSupabase, input.userId, now);
  if (error) return { ok: false };
  const used = (data ?? []).reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
  return { ok: true, limitSeconds, availableSeconds: limitSeconds - used - getInFlightReservedCloudSeconds(input.userId, now) };
}

export async function reserveCloudTranscriptionMinutes(input: {
  userId: string;
  billingPlanId: BillingPlanId;
  requestedSeconds: number;
  userSupabase: BillingUsageSupabase;
  adminSupabase?: unknown;
  aiJobId?: string | null;
  now?: Date;
}): Promise<ReserveCloudMinutesResult> {
  const requestedSeconds = Math.max(1, Math.ceil(input.requestedSeconds));
  const maxPerTranscription = maxCloudTranscriptionSecondsForBillingPlan(
    input.billingPlanId,
  );
  if (
    maxPerTranscription !== null &&
    requestedSeconds > maxPerTranscription
  ) {
    return {
      ok: false,
      reason:
        "This recording is longer than the cloud transcription limit for this plan.",
    };
  }

  const monthlyLimit = cloudTranscriptionLimitSecondsForBillingPlan(
    input.billingPlanId,
  );
  if (monthlyLimit === null) return { ok: true, reservation: null };
  if (monthlyLimit <= 0) {
    return {
      ok: false,
      reason: "Cloud transcription is not included on this plan.",
    };
  }

  const countLimit = includedCloudTranscriptionCountForBillingPlan(
    input.billingPlanId,
  );
  const now = input.now ?? new Date();
  const key = monthKeyFor(input.userId, now);
  const admin = input.adminSupabase as AdminRpcSupabase | null | undefined;

  // Prefer the transactional Postgres reservation RPC when available.
  if (typeof admin?.rpc === "function") {
    const reserveArgs: Record<string, unknown> = {
      p_owner_id: input.userId,
      p_requested_seconds: requestedSeconds,
      p_monthly_limit_seconds: monthlyLimit,
      p_count_limit: countLimit,
      ...(input.aiJobId ? { p_ai_job_id: input.aiJobId } : {}),
    };
    const rpcResult = await callReserveRpc(admin, reserveArgs);
    if (rpcResult.handled) {
      if (!rpcResult.ok) return { ok: false, reason: rpcResult.reason };
      const releaseInFlight = addInFlight(key, requestedSeconds);
      const reservationId = rpcResult.reservationId;
      let settled = false;
      let released = false;
      return {
        ok: true,
        reservation: {
          ownerId: input.userId,
          reservedSeconds: requestedSeconds,
          reservationId,
          isSettled: () => settled,
          async attachJob(aiJobId: string, attemptId: string) {
            if (!reservationId || !aiJobId || settled || released) {
              return { ok: true };
            }
            try {
              const response = await invokeRpc(
                admin,
                "attach_cloud_transcription_reservation_job",
                {
                  p_reservation_id: reservationId,
                  p_ai_job_id: aiJobId,
                  p_attempt_id: attemptId,
                },
              );
              if (response?.error) {
                if (isMissingRpcError(response.error)) return { ok: true };
                return {
                  ok: false,
                  reason:
                    response.error.message ??
                    "Could not link reservation to AI job.",
                };
              }
              return { ok: true };
            } catch (error) {
              return {
                ok: false,
                reason:
                  error instanceof Error
                    ? error.message
                    : "Could not link reservation to AI job.",
              };
            }
          },
          async settle(
            actualSeconds: number,
            aiJobId?: string | null,
            usageEvent?: CloudTranscriptionUsageSettlementPayload,
          ): Promise<SettleCloudMinutesResult> {
            if (settled) return { ok: true, usageRecordedInRpc: true };
            if (!reservationId) {
              settled = true;
              releaseInFlight();
              return { ok: true, usageRecordedInRpc: false };
            }
            const settleArgs: Record<string, unknown> = {
              p_reservation_id: reservationId,
              p_actual_seconds: Math.max(0, Math.ceil(actualSeconds)),
              p_ai_job_id: aiJobId ?? null,
              ...(usageEvent
                ? {
                    p_organization_id: usageEvent.organizationId ?? null,
                    p_source_id: usageEvent.sourceId,
                    p_source_table: usageEvent.sourceTable,
                    p_provider_name: usageEvent.providerName ?? null,
                    p_provider_model: usageEvent.providerModel ?? null,
                    p_provider_profile: usageEvent.providerProfile ?? null,
                    p_provider_request_id: usageEvent.providerRequestId ?? null,
                    p_metadata: usageEvent.metadata ?? {},
                  }
                : {}),
            };
            try {
              const response = await invokeRpc(
                admin,
                "settle_cloud_transcription_minutes",
                settleArgs,
              );
              if (response?.error) {
                return {
                  ok: false,
                  reason:
                    response.error.message ??
                    "Could not settle cloud transcription minutes.",
                };
              }
              const raw = Array.isArray(response?.data)
                ? response.data[0]
                : response?.data;
              if (
                raw &&
                typeof raw === "object" &&
                "ok" in raw &&
                (raw as { ok?: unknown }).ok === false
              ) {
                const reason = (raw as { reason?: unknown }).reason;
                return {
                  ok: false,
                  reason:
                    typeof reason === "string" && reason
                      ? reason
                      : "Could not settle cloud transcription minutes.",
                };
              }
              const usageRecordedInRpc =
                Boolean(
                  raw &&
                    typeof raw === "object" &&
                    (raw as { usage_recorded?: unknown }).usage_recorded === true,
                );
              settled = true;
              releaseInFlight();
              return { ok: true, usageRecordedInRpc };
            } catch (error) {
              return {
                ok: false,
                reason:
                  error instanceof Error
                    ? error.message
                    : "Could not settle cloud transcription minutes.",
              };
            }
          },
          async release(): Promise<ReleaseCloudMinutesResult> {
            if (settled || released) return { ok: true };
            if (!reservationId) {
              released = true;
              releaseInFlight();
              return { ok: true };
            }
            try {
              const response = await invokeRpc(
                admin,
                "release_cloud_transcription_minutes",
                {
                  p_reservation_id: reservationId,
                },
              );
              if (response?.error) {
                return {
                  ok: false,
                  reason:
                    response.error.message ??
                    "Could not release cloud transcription minutes.",
                };
              }
              released = true;
              releaseInFlight();
              return { ok: true };
            } catch (error) {
              return {
                ok: false,
                reason:
                  error instanceof Error
                    ? error.message
                    : "Could not release cloud transcription minutes.",
              };
            }
          },
        },
      };
    }
  }

  // Fallback path (when the DB RPC is unavailable or not yet deployed): read
  // posted monthly usage and atomically reserve against the per-account
  // in-flight ledger before yielding to the next microtask.
  const { data, error } = await postedThisMonth(input.userSupabase, input.userId, now);
  if (error) {
    return {
      ok: false,
      reason: dbErrorReason(error, "Could not check cloud transcription usage. Try again."),
    };
  }

  const inFlight = inFlightByAccountMonth.get(key) ?? { seconds: 0, count: 0 };
  if (countLimit !== null && (data ?? []).length + inFlight.count >= countLimit) {
    return {
      ok: false,
      reason: `Free accounts include ${countLimit} cloud transcriptions total.`,
    };
  }

  const usedSeconds = (data ?? []).reduce(
    (sum: number, row: { quantity?: number | null }) =>
      sum + Number(row.quantity ?? 0),
    0,
  );
  if (usedSeconds + inFlight.seconds + requestedSeconds > monthlyLimit) {
    return {
      ok: false,
      reason: "Monthly cloud transcription limit reached for this plan.",
    };
  }

  const releaseInFlight = addInFlight(key, requestedSeconds);
  let settled = false;
  let released = false;
  return {
    ok: true,
    reservation: {
      ownerId: input.userId,
      reservedSeconds: requestedSeconds,
      reservationId: null,
      isSettled: () => settled,
      async attachJob() {
        return { ok: true };
      },
      async settle() {
        if (!settled && !released) {
          settled = true;
          releaseInFlight();
        }
        return { ok: true, usageRecordedInRpc: false };
      },
      async release() {
        if (!settled && !released) {
          released = true;
          releaseInFlight();
        }
        return { ok: true };
      },
    },
  };
}

async function invokeRpc(
  admin: AdminRpcSupabase,
  fn: string,
  args: Record<string, unknown>,
): Promise<RpcResponse | null> {
  const call = admin.rpc?.(fn, args);
  if (!call) return null;
  if (typeof call.maybeSingle === "function") {
    return call.maybeSingle();
  }
  return call;
}

function isMissingRpcError(error: { code?: string; message?: string }): boolean {
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    message.includes("could not find the function") ||
    message.includes("does not exist")
  );
}

async function callReserveRpc(
  admin: AdminRpcSupabase,
  args: Record<string, unknown>,
): Promise<
  | { handled: false }
  | { handled: true; ok: true; reservationId: string | null }
  | { handled: true; ok: false; reason: string }
> {
  try {
    const response = await invokeRpc(
      admin,
      "reserve_cloud_transcription_minutes",
      args,
    );
    if (response?.error) {
      if (isMissingRpcError(response.error)) {
        return { handled: false };
      }
      return {
        handled: true,
        ok: false,
        reason:
          response.error.message ??
          "Could not reserve cloud transcription minutes.",
      };
    }
    const raw = Array.isArray(response?.data) ? response.data[0] : response?.data;
    if (!raw || typeof raw !== "object" || !("ok" in raw)) {
      return { handled: false };
    }
    const row = raw as {
      ok?: boolean;
      reservation_id?: string | null;
      reason?: string | null;
    };
    if (row.ok !== true) {
      return {
        handled: true,
        ok: false,
        reason:
          typeof row.reason === "string" && row.reason
            ? row.reason
            : "Monthly cloud transcription limit reached for this plan.",
      };
    }
    return {
      handled: true,
      ok: true,
      reservationId:
        typeof row.reservation_id === "string" ? row.reservation_id : null,
    };
  } catch {
    return { handled: false };
  }
}
