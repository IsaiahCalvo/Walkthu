import "server-only";

import { isOwnedPackageStoragePath } from "@/lib/suite/walk-package-load";

import { randomUUID } from "node:crypto";
import type { MeetingIntelligence } from "@walkthrough/shared";
import {
  accountPlanFromMetadata,
  billingPlanIdFromMetadata,
  canUseCloudTranscription,
  parseBillingPlanId,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";
import type { createClient } from "@/utils/supabase/server";
import { claimAiJob, enqueueAiJob } from "@/lib/ai-job-repository";
import { findReusableTranscriptionJob } from "@/lib/ai-job-reuse-lookup";
import {
  DEFAULT_AI_JOB_LEASE_SECONDS,
  evaluateReusedAiJob,
  markExhaustedAiJobFailed,
} from "@/lib/ai-job-recovery";
import {
  reserveCloudTranscriptionMinutes,
  type CloudMinutesReservation,
} from "@/lib/cloud-transcription-quota";
import {
  assertPaidAiUsageAllowed,
  isCloudAiEnabled,
  type PaidAiGuardSupabase,
} from "@/lib/paid-ai-guard";
import {
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "@/lib/transcription-job-worker";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export type TranscribeWalkthroughAudioInput = {
  walkthroughId: string;
  recordingId: string;
  mode?: "auto" | "offline" | "cloud";
};
export type TranscribeWalkthroughAudioResult =
  | {
      ok: true;
      rawTranscriptId: string;
      cleanedTranscriptId: string;
      rawText: string;
      cleanedText: string;
      actionItems: Array<{
        id: string;
        title: string;
        status: "open";
        createdAt: string;
      }>;
      actionItemCount: number;
      insight?: MeetingIntelligence;
      insightProvider?: "offline" | "cloud" | "fallback";
      insightModel?: string | null;
      transcriptionProvider: "offline" | "cloud";
      transcriptionProviderName?: string | null;
      transcriptionModel: string;
      transcriptionRequestId?: string | null;
      transcriptionComparison?: {
        providerName: string;
        model: string;
        requestId?: string | null;
        storagePath: string;
        textLength: number;
      } | null;
      aiJobId: string;
      aiJobStatus: "succeeded";
      meetingNotesJobId: string | null;
      meetingNotesStatus:
        | "queued"
        | "running"
        | "retrying"
        | "succeeded"
        | "failed"
        | "canceled"
        | "superseded"
        | null;
      meetingNotesError?: string;
    }
  | { ok: false; reason: string; aiJobId?: string; aiJobStatus?: string };

export async function transcribeAuthorizedRecording(
  input: TranscribeWalkthroughAudioInput,
  user: { id: string; accountPlan: AccountPlan; billingPlanId: BillingPlanId },
  supabase: Awaited<ReturnType<typeof createClient>>,
  access: { walkthroughId: string; organizationId?: string | null },
  ownerOnly = false,
): Promise<TranscribeWalkthroughAudioResult> {
  const query = supabase
    .from("audio_recordings")
    .select(
      "id, walkthrough_id, storage_path, ended_at, duration_ms, updated_at",
    )
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  if (ownerOnly) query.eq("owner_id", user.id);
  const { data: recording, error: recordingErr } = await query.maybeSingle();
  if (recordingErr || !recording) {
    return { ok: false, reason: "Recording not found." };
  }
  if (ownerOnly && (!recording.storage_path ||
      !isOwnedPackageStoragePath(recording.storage_path, user.id, access.walkthroughId))) {
    return { ok: false, reason: "Recording audio not found." };
  }
  if (!recording.ended_at) {
    return { ok: false, reason: "Stop recording before transcribing." };
  }

  const requestedMode = input.mode ?? "auto";
  const estimatedSeconds = Math.max(
    1,
    Math.ceil(Number(recording.duration_ms ?? 0) / 1000),
  );
  const sourceHash = [
    recording.storage_path ?? "missing-storage",
    recording.duration_ms ?? "unknown-duration",
    recording.ended_at ?? "open-recording",
    recording.updated_at ?? "unknown-updated-at",
  ].join(":");
  let cachedAdminSupabase: ReturnType<typeof createSupabaseAdminClient> | null =
    null;
  const getAdminSupabase = () =>
    (cachedAdminSupabase ??= createSupabaseAdminClient());

  // Cloud quota, reservations and usage always belong to the job owner's
  // account and plan (#630). Look for the shared job first, so an editor
  // retrying someone else's job is checked against the owner's plan only.
  const cloudPossible =
    requestedMode === "cloud" ||
    (requestedMode === "auto" && isCloudAiEnabled(process.env));
  const existingJob = !cloudPossible
    ? null
    : await findReusableTranscriptionJob(getAdminSupabase(), {
          walkthroughId: access.walkthroughId,
          sourceTable: "audio_recordings",
          sourceId: recording.id,
          sourceHash,
          targetKind: "raw_and_cleaned",
          ownerId: ownerOnly ? user.id : undefined,
        });

  let billing: CloudBillingSetup = { effectiveMode: "offline", reservation: null, autoCloudUnavailable: null };
  let billingOwnerId = existingJob?.ownerId ?? user.id;
  let keepReservationHeld = false;
  try {
    const setup = await setUpCloudBilling({
      requestedMode,
      cloudPossible,
      ownerId: billingOwnerId,
      user,
      userSupabase: supabase,
      adminSupabase: getAdminSupabase,
      estimatedSeconds,
      aiJobId: existingJob?.id ?? null,
      jobMetadata: existingJob?.metadata ?? null,
    });
    if (!setup.ok) return setup;
    billing = setup;

    const aiSupabase = getAdminSupabase();
    const enqueue = await enqueueAiJob({
      supabase: aiSupabase,
      ownerId: user.id,
      organizationId: access.organizationId ?? null,
      walkthroughId: access.walkthroughId,
      surface: "transcription",
      source: {
        table: "audio_recordings",
        id: recording.id,
        hash: sourceHash,
        updatedAt: recording.updated_at,
      },
      provider: {
        profile: billing.effectiveMode,
      },
      target: {
        table: "transcripts",
        kind: "raw_and_cleaned",
      },
      maxAttempts: billing.effectiveMode === "offline" ? 2 : 3,
      metadata: {
        requestedMode,
        effectiveMode: billing.effectiveMode,
        estimatedSeconds,
        billingPlanId: user.billingPlanId,
      },
    });
    if (!enqueue.ok) return enqueue;
    if (ownerOnly && enqueue.job.ownerId !== user.id) {
      return { ok: false, reason: "A transcription job already exists for this recording." };
    }

    if (enqueue.reused) {
      const action = evaluateReusedAiJob(
        enqueue.job,
        new Date(),
        DEFAULT_AI_JOB_LEASE_SECONDS,
      );
      if (action === "complete") {
        return { ok: false, reason: "Transcription is already complete.", aiJobId: enqueue.job.id, aiJobStatus: enqueue.job.status };
      }
      if (action === "in_progress") {
        return { ok: false, reason: "Transcription is already in progress.", aiJobId: enqueue.job.id, aiJobStatus: enqueue.job.status };
      }
      if (action === "exhausted") {
        await markExhaustedAiJobFailed(aiSupabase, enqueue.job);
        return {
          ok: false,
          reason:
            "Transcription failed after reaching its retry limit. Try again.",
        };
      }

      // action === "claimable": fall through to claim & run the stuck job (#626).
    }

    // The job that runs may not be the one the lookup found: someone else's
    // job appeared before the enqueue, or the looked-up job ended and the
    // enqueue made a new one for this user. Bill the owner of the job that runs.
    const jobOwnerId = enqueue.job.ownerId ?? user.id;
    if (jobOwnerId !== billingOwnerId) {
      if (billing.reservation) {
        await billing.reservation.release();
        billing = { ...billing, reservation: null };
      }
      billingOwnerId = jobOwnerId;
      const moved = await setUpCloudBilling({
        requestedMode,
        cloudPossible,
        ownerId: billingOwnerId,
        user,
        userSupabase: supabase,
        adminSupabase: getAdminSupabase,
        estimatedSeconds,
        aiJobId: enqueue.job.id,
        jobMetadata: enqueue.job.metadata,
      });
      if (!moved.ok) return moved;
      billing = moved;
    }
    const claimed = await claimAiJob({
      supabase: aiSupabase,
      workerId: `transcription-action:${user.id}:${randomUUID()}`,
      jobId: enqueue.job.id,
    });
    if (!claimed.ok) {
      // Lost the claim: only this request's own (unlinked) hold is released,
      // in finally. The winner's hold is never touched.
      if (enqueue.reused && claimed.reason === "No runnable AI job found.") {
        return { ok: false, reason: "Transcription is already in progress.", aiJobId: enqueue.job.id, aiJobStatus: enqueue.job.status };
      }
      return claimed;
    }

    const reservation = billing.reservation;
    if (reservation?.reservationId) {
      await reservation.attachJob(enqueue.job.id, claimed.attempt.id);
    }

    const result = await executeTranscriptionJob({
      supabase: aiSupabase as unknown as TranscriptionJobSupabase,
      job: claimed.job,
      attemptId: claimed.attempt.id,
      ownerId: claimed.job.ownerId ?? billingOwnerId,
      walkthroughId: access.walkthroughId,
      recording,
      effectiveMode: billing.effectiveMode,
      estimatedSeconds,
      autoCloudUnavailableReason: billing.autoCloudUnavailable?.reason ?? null,
      cloudMinutesReservation: reservation,
    });
    if (!result.ok) return result;

    if (
      reservation &&
      result.transcriptionProvider !== "offline" &&
      !reservation.isSettled()
    ) {
      // Settle with the usage row, so the hold is never closed without its
      // charge. If it still fails, the hold stays and the database posts it
      // as usage once it expires.
      const usagePayload = {
        organizationId: claimed.job.organizationId ?? access.organizationId ?? null,
        sourceId: recording.id,
        sourceTable: "audio_recordings",
        providerName: result.transcriptionProviderName ?? null,
        providerModel: result.transcriptionModel,
        providerProfile: billing.effectiveMode,
        providerRequestId: result.transcriptionRequestId ?? null,
        metadata: {
          walkthroughId: access.walkthroughId,
          recordingId: recording.id,
          transcriptionModel: result.transcriptionModel,
          transcriptionProvider: result.transcriptionProvider,
          transcriptionProviderName: result.transcriptionProviderName ?? null,
        },
      };
      let settled = await reservation.settle(
        estimatedSeconds,
        result.aiJobId,
        usagePayload,
      );
      if (!settled.ok) {
        settled = await reservation.settle(
          estimatedSeconds,
          result.aiJobId,
          usagePayload,
        );
      }
      if (!settled.ok) {
        keepReservationHeld = true;
        console.warn("[cloud_transcription_quota] settle failed after retries", {
          jobId: result.aiJobId,
          ownerId: reservation.ownerId,
          reason: settled.reason,
        });
      }
    }

    return result;
  } finally {
    const reservation = billing.reservation;
    if (reservation && !reservation.isSettled() && !keepReservationHeld) {
      await reservation.release();
    }
  }
}

type CloudBillingSetup = {
  effectiveMode: "auto" | "offline" | "cloud";
  reservation: CloudMinutesReservation | null;
  autoCloudUnavailable: { ok: false; reason: string } | null;
};

/**
 * Checks and reserves cloud minutes on the billing owner's account and plan.
 * Cloud mode refuses outright; Auto falls back to Offline.
 */
async function setUpCloudBilling(input: {
  requestedMode: "auto" | "offline" | "cloud";
  cloudPossible: boolean;
  ownerId: string;
  user: { id: string; accountPlan: AccountPlan; billingPlanId: BillingPlanId };
  userSupabase: unknown;
  adminSupabase: () => unknown;
  estimatedSeconds: number;
  aiJobId: string | null;
  jobMetadata: Record<string, unknown> | null;
}): Promise<({ ok: true } & CloudBillingSetup) | { ok: false; reason: string }> {
  const { requestedMode, ownerId, estimatedSeconds } = input;
  const offline = async (
    autoCloudUnavailable: { ok: false; reason: string } | null,
  ): Promise<({ ok: true } & CloudBillingSetup) | { ok: false; reason: string }> => {
    const guard = await assertPaidAiUsageAllowed({
      supabase: input.userSupabase as PaidAiGuardSupabase,
      ownerId: input.user.id,
      feature: "cloud_transcription",
      mode: "offline",
      requestedSeconds: estimatedSeconds,
    });
    if (!guard.ok) return guard;
    return { ok: true, effectiveMode: "offline", reservation: null, autoCloudUnavailable };
  };

  // Offline, or Auto while Cloud AI is off on this server: the local model.
  if (!input.cloudPossible) return offline(null);

  const isOwner = ownerId === input.user.id;
  const adminSupabase = input.adminSupabase();
  const plan = isOwner
    ? {
        ok: true as const,
        accountPlan: input.user.accountPlan,
        billingPlanId: input.user.billingPlanId,
      }
    : await resolveBillingPlanForOwner(adminSupabase, ownerId, input.jobMetadata);
  if (!plan.ok) {
    return requestedMode === "cloud" ? plan : offline(plan);
  }

  if (requestedMode === "cloud" && !canUseCloudTranscription(plan.accountPlan)) {
    return {
      ok: false,
      reason: "Cloud transcription is not available on this account.",
    };
  }

  const usageSupabase = (
    isOwner || typeof (adminSupabase as { from?: unknown })?.from !== "function"
      ? input.userSupabase
      : adminSupabase
  ) as Parameters<typeof reserveCloudTranscriptionMinutes>[0]["userSupabase"];

  const reserved = await reserveCloudTranscriptionMinutes({
    userId: ownerId,
    billingPlanId: plan.billingPlanId,
    requestedSeconds: estimatedSeconds,
    userSupabase: usageSupabase,
    adminSupabase,
    aiJobId: input.aiJobId,
  });
  if (!reserved.ok) {
    return requestedMode === "cloud" ? reserved : offline(reserved);
  }
  const reservation = reserved.reservation;
  const effectiveMode = requestedMode;

  const paidAiUsage = await assertPaidAiUsageAllowed({
    supabase: usageSupabase as unknown as PaidAiGuardSupabase,
    ownerId,
    feature: "cloud_transcription",
    mode: effectiveMode,
    requestedSeconds: estimatedSeconds,
    ...(reservation ? { alreadyReservedSeconds: reservation.reservedSeconds } : {}),
  });
  if (!paidAiUsage.ok) {
    await reservation?.release();
    // The requester's own guard refusal ends the request; on someone else's
    // job, Auto still runs the local model.
    return requestedMode === "cloud" || isOwner ? paidAiUsage : offline(paidAiUsage);
  }

  return { ok: true, effectiveMode, reservation, autoCloudUnavailable: null };
}

async function resolveBillingPlanForOwner(
  adminSupabase: unknown,
  ownerId: string,
  jobMetadata?: Record<string, unknown> | null,
): Promise<
  | { ok: true; accountPlan: AccountPlan; billingPlanId: BillingPlanId }
  | { ok: false; reason: string }
> {
  // Call through the admin object: the SDK method reads this.fetch, so a
  // detached reference fails before any request is made.
  const admin = (
    adminSupabase as {
      auth?: {
        admin?: {
          getUserById?: (id: string) => Promise<{
            data?: {
              user?: {
                email?: string | null;
                user_metadata?: Record<string, unknown> | null;
                app_metadata?: Record<string, unknown> | null;
              } | null;
            } | null;
            error?: { message?: string } | null;
          }>;
        };
      };
    } | null
  )?.auth?.admin;
  const getUserById =
    typeof admin?.getUserById === "function"
      ? (id: string) => admin.getUserById!(id)
      : undefined;

  if (typeof getUserById === "function") {
    try {
      const { data, error } = await getUserById(ownerId);
      if (error || !data?.user) {
        return {
          ok: false,
          reason: "Could not verify the job owner's billing plan.",
        };
      }
      const userMeta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
      const email = data.user.email ?? null;
      return {
        ok: true,
        accountPlan: accountPlanFromMetadata(userMeta, email, process.env, appMeta),
        billingPlanId: billingPlanIdFromMetadata(
          userMeta,
          email,
          process.env,
          appMeta,
        ),
      };
    } catch {
      return {
        ok: false,
        reason: "Could not verify the job owner's billing plan.",
      };
    }
  }

  const billingPlanId = parseBillingPlanId(jobMetadata?.billingPlanId);
  const accountPlan: AccountPlan =
    billingPlanId === "developer"
      ? "developer"
      : billingPlanId === "enterprise"
        ? "enterprise"
        : billingPlanId.startsWith("pro_")
          ? "pro"
          : "free";
  return { ok: true, accountPlan, billingPlanId };
}
