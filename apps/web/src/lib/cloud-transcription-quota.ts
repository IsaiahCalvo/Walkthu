import "server-only";

import {
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  type BillingPlanId,
} from "./account-plan";

export type CloudMinutesReservation = {
  reservedSeconds: number;
  reservationId: string | null;
  settle(actualSeconds: number, aiJobId?: string | null): Promise<void>;
  release(): Promise<void>;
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

type AdminRpcSupabase = {
  rpc?: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> & {
    maybeSingle?: () => PromiseLike<{
      data: unknown;
      error: { code?: string; message?: string } | null;
    }>;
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

export async function reserveCloudTranscriptionMinutes(input: {
  userId: string;
  billingPlanId: BillingPlanId;
  requestedSeconds: number;
  userSupabase: BillingUsageSupabase;
  adminSupabase?: unknown;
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
    const rpcResult = await callReserveRpc(admin, {
      p_owner_id: input.userId,
      p_requested_seconds: requestedSeconds,
      p_monthly_limit_seconds: monthlyLimit,
      p_count_limit: countLimit,
    });
    if (rpcResult.handled) {
      if (!rpcResult.ok) return { ok: false, reason: rpcResult.reason };
      const releaseInFlight = addInFlight(key, requestedSeconds);
      const reservationId = rpcResult.reservationId;
      let finalized = false;
      return {
        ok: true,
        reservation: {
          reservedSeconds: requestedSeconds,
          reservationId,
          async settle(actualSeconds: number, aiJobId?: string | null) {
            if (finalized) return;
            finalized = true;
            releaseInFlight();
            if (!reservationId) return;
            try {
              await admin.rpc?.("settle_cloud_transcription_minutes", {
                p_reservation_id: reservationId,
                p_actual_seconds: Math.max(0, Math.ceil(actualSeconds)),
                p_ai_job_id: aiJobId ?? null,
              });
            } catch {
              // Best-effort settlement; reservation also has an expiry TTL.
            }
          },
          async release() {
            if (finalized) return;
            finalized = true;
            releaseInFlight();
            if (!reservationId) return;
            try {
              await admin.rpc?.("release_cloud_transcription_minutes", {
                p_reservation_id: reservationId,
              });
            } catch {
              // Best-effort release; reservation also has an expiry TTL.
            }
          },
        },
      };
    }
  }

  // Fallback path (when the DB RPC is unavailable or not yet deployed): read
  // posted monthly usage and atomically reserve against the per-account
  // in-flight ledger before yielding to the next microtask.
  const monthStart = new Date(now.getTime());
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data, error } = await input.userSupabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", input.userId)
    .eq("feature", "cloud_transcription")
    .gte("created_at", monthStart.toISOString());
  if (error) {
    return {
      ok: false,
      reason: error.message ?? "Could not check cloud transcription usage.",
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
  let finalized = false;
  return {
    ok: true,
    reservation: {
      reservedSeconds: requestedSeconds,
      reservationId: null,
      async settle() {
        if (finalized) return;
        finalized = true;
        releaseInFlight();
      },
      async release() {
        if (finalized) return;
        finalized = true;
        releaseInFlight();
      },
    },
  };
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
    const call = admin.rpc!("reserve_cloud_transcription_minutes", args);
    const response =
      typeof call?.maybeSingle === "function"
        ? await call.maybeSingle()
        : await call;
    if (response?.error) {
      const code = response.error.code ?? "";
      const message = (response.error.message ?? "").toLowerCase();
      if (
        code === "42883" ||
        code === "PGRST202" ||
        message.includes("could not find the function") ||
        message.includes("does not exist")
      ) {
        return { handled: false };
      }
      return {
        handled: true,
        ok: false,
        reason: response.error.message ?? "Could not reserve cloud transcription minutes.",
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
      reservationId: typeof row.reservation_id === "string" ? row.reservation_id : null,
    };
  } catch {
    return { handled: false };
  }
}
