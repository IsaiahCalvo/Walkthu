"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import {
  enqueueTtsJob,
  type TtsJobSupabase,
  type TtsProviderIdentity,
  type TtsSourceIdentity,
  type TtsVoiceSettings,
} from "@/lib/tts-job-repository";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  assertPaidAiTextUsageAllowed,
  type PaidAiGuardSupabase,
} from "@/lib/paid-ai-guard";
import { recordBillingUsageEvent } from "@/lib/billing-usage-events";
import { createClient } from "@/utils/supabase/server";

export type EnqueueTtsInput = {
  walkthroughId: string;
  anchor: unknown;
  sourceText: string;
  source: TtsSourceIdentity;
  provider: TtsProviderIdentity;
  voiceId: string;
  voiceSettings?: TtsVoiceSettings | null;
  outputMimeType?: string | null;
  generationNonce?: string | null;
};

export type EnqueueTtsResult =
  | {
      ok: true;
      aiJobId: string;
      aiJobStatus:
        | "queued"
        | "running"
        | "retrying"
        | "succeeded"
        | "failed"
        | "canceled"
        | "superseded";
      reused: boolean;
      idempotencyKey: string;
      anchorHash: string;
      sourceTextHash: string;
    }
  | { ok: false; reason: string };

export async function enqueueTtsAction(input: EnqueueTtsInput): Promise<EnqueueTtsResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }

  const { data: walkthrough, error: walkthroughErr } = await supabase
    .from("walkthroughs")
    .select("id,organization_id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (walkthroughErr || !walkthrough) {
    return {
      ok: false,
      reason: walkthroughErr?.message ?? "Walkthrough not found.",
    };
  }

  const paidAiGuard = await assertPaidAiTextUsageAllowed({
    supabase: supabase as unknown as PaidAiGuardSupabase,
    ownerId: user.id,
    feature: "tts",
    mode: "cloud",
    requestedCharacters: input.sourceText.length,
  });
  if (!paidAiGuard.ok) return paidAiGuard;

  const aiSupabase = createSupabaseAdminClient();
  const enqueue = await enqueueTtsJob({
    supabase: aiSupabase as unknown as TtsJobSupabase,
    ownerId: user.id,
    organizationId: walkthrough.organization_id ?? null,
    walkthroughId: input.walkthroughId,
    anchor: input.anchor,
    sourceText: input.sourceText,
    source: input.source,
    provider: input.provider,
    voiceId: input.voiceId,
    voiceSettings: input.voiceSettings ?? null,
    outputMimeType: input.outputMimeType ?? null,
    generationNonce: input.generationNonce ?? null,
  });
  if (!enqueue.ok) return enqueue;

  if (!enqueue.reused) {
    const usage = await recordBillingUsageEvent({
      supabase: aiSupabase,
      userId: user.id,
      organizationId: walkthrough.organization_id ?? null,
      feature: "tts",
      quantity: input.sourceText.length,
      unit: "characters",
      sourceId: input.source.id,
      sourceTable: input.source.table,
      aiJobId: enqueue.job.id,
      providerName: input.provider.name,
      providerModel: input.provider.model,
      providerProfile: input.provider.profile ?? null,
      metadata: {
        walkthroughId: input.walkthroughId,
        sourceTextHash: enqueue.identity.sourceTextHash,
        voiceId: enqueue.identity.voiceId,
      },
    });
    if (!usage.ok) {
      console.warn("[billing_usage_events] TTS insert failed", usage.reason);
    }
  }

  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return {
    ok: true,
    aiJobId: enqueue.job.id,
    aiJobStatus: enqueue.job.status,
    reused: enqueue.reused,
    idempotencyKey: enqueue.identity.idempotencyKey,
    anchorHash: enqueue.identity.anchorHash,
    sourceTextHash: enqueue.identity.sourceTextHash,
  };
}
