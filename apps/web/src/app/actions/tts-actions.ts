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
    .is("deleted_at", null)
    .maybeSingle();
  if (walkthroughErr || !walkthrough) {
    return {
      ok: false,
      reason: walkthroughErr?.message ?? "Walkthrough not found.",
    };
  }

  const enqueue = await enqueueTtsJob({
    supabase: supabase as unknown as TtsJobSupabase,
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
