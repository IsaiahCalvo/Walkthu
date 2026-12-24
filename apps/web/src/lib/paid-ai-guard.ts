import "server-only";

import { getInFlightReservedCloudSeconds } from "./cloud-transcription-quota";
import { dbErrorReason } from "@/lib/db-error-reason";

export type PaidAiMode = "auto" | "offline" | "cloud";
export type PaidAiFeature = "cloud_transcription" | "meeting_notes" | "tts";

export type PaidAiGuardSupabase = {
  from: (table: string) => GuardTableBuilder;
};

type GuardTableBuilder = {
  select: (
    columns: string,
    options?: { count?: "exact"; head?: boolean },
  ) => GuardQueryBuilder;
};

type GuardQueryBuilder = PromiseLike<{
  data: Array<{ quantity?: number | null; metadata?: unknown }> | null;
  error: GuardError | null;
  count?: number | null;
}> & {
  eq: (column: string, value: unknown) => GuardQueryBuilder;
  in: (column: string, value: unknown[]) => GuardQueryBuilder;
  gte: (column: string, value: unknown) => GuardQueryBuilder;
};

type GuardError = {
  message?: string;
};

export type AssertPaidAiUsageAllowedInput = {
  supabase: PaidAiGuardSupabase;
  ownerId: string;
  feature: PaidAiFeature;
  mode: PaidAiMode;
  requestedSeconds?: number | null;
  /** Seconds already held by this request's active reservation to avoid double-counting. */
  alreadyReservedSeconds?: number | null;
  requestedCharacters?: number | null;
  env?: Record<string, string | undefined>;
  now?: Date;
};

export type PaidAiUsageGuardResult =
  | { ok: true }
  | { ok: false; reason: string };

const ACTIVE_AI_JOB_STATUSES = ["queued", "running", "retrying"];
// Failures after an engine took the audio: it may have billed for it.
const MAYBE_BILLED_FAILURE_CODES = ["provider_timeout", "empty_output"];
const PAID_AI_PROVIDER_PROFILES = ["auto", "cloud"];

const DEFAULT_MAX_ACTIVE_PAID_AI_JOBS_PER_USER = 2;
const DEFAULT_MAX_PAID_AI_JOBS_PER_HOUR_PER_USER = 8;
const DEFAULT_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY = 3 * 60 * 60;
// A 3-hour walk, the most a day transcribes, is about 162,000 characters (#859).
const DEFAULT_MAX_MEETING_NOTES_CHARS = 200_000;
const DEFAULT_MAX_MEETING_NOTES_CHARS_PER_DAY = 300_000;
const DEFAULT_MAX_TTS_CHARS = 5_000;
const DEFAULT_MAX_TTS_CHARS_PER_DAY = 50_000;

export function paidAiCanUseCloud(mode: PaidAiMode): boolean {
  return mode === "auto" || mode === "cloud";
}

export async function assertPaidAiUsageAllowed(
  input: AssertPaidAiUsageAllowedInput,
): Promise<PaidAiUsageGuardResult> {
  if (!paidAiCanUseCloud(input.mode)) return { ok: true };

  const env = input.env ?? process.env;
  if (!isCloudAiEnabled(env)) {
    return { ok: false, reason: "Cloud AI is currently disabled." };
  }

  const activeLimit = positiveInteger(
    env.WALKTHROUGH_AI_MAX_ACTIVE_JOBS_PER_USER,
    DEFAULT_MAX_ACTIVE_PAID_AI_JOBS_PER_USER,
  );
  const activeCount = await countRows(
    input.supabase
      .from("ai_jobs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", input.ownerId)
      .in("status", ACTIVE_AI_JOB_STATUSES)
      .in("provider_profile", PAID_AI_PROVIDER_PROFILES),
  );
  if (!activeCount.ok) return activeCount;
  if (activeCount.count >= activeLimit) {
    return {
      ok: false,
      reason: "Too many AI jobs are already running. Try again shortly.",
    };
  }

  const now = input.now ?? new Date();
  const hourStart = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const hourlyLimit = positiveInteger(
    env.WALKTHROUGH_AI_MAX_JOBS_PER_HOUR_PER_USER,
    DEFAULT_MAX_PAID_AI_JOBS_PER_HOUR_PER_USER,
  );
  const recentCount = await countRows(
    input.supabase
      .from("ai_jobs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", input.ownerId)
      .in("provider_profile", PAID_AI_PROVIDER_PROFILES)
      .gte("created_at", hourStart),
  );
  if (!recentCount.ok) return recentCount;
  if (recentCount.count >= hourlyLimit) {
    return {
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    };
  }

  if (input.feature !== "cloud_transcription") return { ok: true };

  const requestedSeconds = Math.max(0, Math.ceil(input.requestedSeconds ?? 0));
  const quota = await getDailyCloudTranscriptionQuota(input, input.alreadyReservedSeconds);
  if (!quota.ok) return quota;
  if (requestedSeconds > quota.availableSeconds) {
    return {
      ok: false,
      reason: "Daily cloud transcription safety limit reached. Try again later.",
    };
  }

  return { ok: true };
}

export async function getDailyCloudTranscriptionQuota(
  input: Pick<AssertPaidAiUsageAllowedInput, "supabase" | "ownerId" | "now" | "env">,
  alreadyReservedSeconds?: number | null,
): Promise<{ ok: true; limitSeconds: number; availableSeconds: number } | { ok: false; reason: string }> {
  const now = input.now ?? new Date();
  const env = input.env ?? process.env;
  const dailySecondsLimit = positiveInteger(
    env.WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY,
    DEFAULT_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY,
  );
  const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const usage = await input.supabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", input.ownerId)
    .eq("feature", "cloud_transcription")
    .gte("created_at", dayStart);
  const usageResult = await usage;
  if (usageResult.error) {
    return {
      ok: false,
      reason: dbErrorReason(usageResult.error, "Could not check AI usage. Try again."),
    };
  }
  // Failed takes write no usage row, so a Transcribe that keeps failing would
  // never reach the cap (#839).
  const failed = await input.supabase
    .from("ai_jobs")
    .select("metadata")
    .eq("owner_id", input.ownerId)
    .eq("surface", "transcription")
    .eq("status", "failed")
    .in("provider_profile", PAID_AI_PROVIDER_PROFILES)
    .in("error_code", MAYBE_BILLED_FAILURE_CODES)
    .gte("created_at", dayStart);
  if (failed.error) {
    return { ok: false, reason: dbErrorReason(failed.error, "Could not check AI usage. Try again.") };
  }
  const usedSeconds =
    (usageResult.data ?? []).reduce((sum, row) => sum + Number(row.quantity ?? 0), 0) +
    (failed.data ?? []).reduce((sum, row) => sum + estimatedSecondsOf(row.metadata), 0);
  const reservedElsewhereSeconds = Math.max(
    0,
    getInFlightReservedCloudSeconds(input.ownerId, now) -
      Math.max(0, Math.ceil(alreadyReservedSeconds ?? 0)),
  );
  return {
    ok: true,
    limitSeconds: dailySecondsLimit,
    availableSeconds: dailySecondsLimit - usedSeconds - reservedElsewhereSeconds,
  };
}

export async function assertPaidAiTextUsageAllowed(
  input: AssertPaidAiUsageAllowedInput,
): Promise<PaidAiUsageGuardResult> {
  const base = await assertPaidAiUsageAllowed(input);
  if (!base.ok || !paidAiCanUseCloud(input.mode)) return base;
  if (input.feature === "cloud_transcription") return base;

  const requestedCharacters = Math.max(
    0,
    Math.ceil(input.requestedCharacters ?? 0),
  );
  const limits = textLimitsForFeature(input.feature, input.env ?? process.env);
  if (!limits) return base;

  if (requestedCharacters > limits.maxPerRequest) {
    return {
      ok: false,
      reason: limits.perRequestReason,
    };
  }

  const now = input.now ?? new Date();
  const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const usage = await input.supabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", input.ownerId)
    .eq("feature", input.feature)
    .gte("created_at", dayStart);
  const usageResult = await usage;
  if (usageResult.error) {
    return {
      ok: false,
      reason: dbErrorReason(usageResult.error, "Could not check AI usage. Try again."),
    };
  }
  const usedCharacters = (usageResult.data ?? []).reduce(
    (sum, row) => sum + Number(row.quantity ?? 0),
    0,
  );
  if (usedCharacters + requestedCharacters > limits.maxPerDay) {
    return {
      ok: false,
      reason: limits.dailyReason,
    };
  }

  return base;
}

export function isCloudAiEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    env.WALKTHROUGH_DISABLE_CLOUD_AI !== "true" &&
    env.WALKTHROUGH_CLOUD_AI_ENABLED === "true"
  );
}

async function countRows(
  query: GuardQueryBuilder,
): Promise<{ ok: true; count: number } | { ok: false; reason: string }> {
  const { error, count, data } = await query;
  if (error) {
    return { ok: false, reason: dbErrorReason(error, "Could not check AI usage. Try again.") };
  }
  if (typeof count === "number") return { ok: true, count };
  return { ok: true, count: data?.length ?? 0 };
}

function estimatedSecondsOf(metadata: unknown): number {
  const seconds = Number((metadata as { estimatedSeconds?: unknown } | null)?.estimatedSeconds);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function textLimitsForFeature(
  feature: PaidAiFeature,
  env: Record<string, string | undefined>,
):
  | {
      maxPerRequest: number;
      maxPerDay: number;
      perRequestReason: string;
      dailyReason: string;
    }
  | null {
  if (feature === "meeting_notes") {
    return {
      maxPerRequest: positiveInteger(
        env.WALKTHROUGH_AI_MAX_MEETING_NOTES_CHARS,
        DEFAULT_MAX_MEETING_NOTES_CHARS,
      ),
      maxPerDay: positiveInteger(
        env.WALKTHROUGH_AI_MAX_MEETING_NOTES_CHARS_PER_DAY,
        DEFAULT_MAX_MEETING_NOTES_CHARS_PER_DAY,
      ),
      perRequestReason: "Transcript is too long for cloud meeting notes.",
      dailyReason: "Daily meeting-notes AI safety limit reached. Try again later.",
    };
  }
  if (feature === "tts") {
    return {
      maxPerRequest: positiveInteger(
        env.WALKTHROUGH_AI_MAX_TTS_CHARS,
        DEFAULT_MAX_TTS_CHARS,
      ),
      maxPerDay: positiveInteger(
        env.WALKTHROUGH_AI_MAX_TTS_CHARS_PER_DAY,
        DEFAULT_MAX_TTS_CHARS_PER_DAY,
      ),
      perRequestReason: "TTS text is too long.",
      dailyReason: "Daily TTS AI safety limit reached. Try again later.",
    };
  }
  return null;
}
