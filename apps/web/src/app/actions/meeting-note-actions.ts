"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { dbErrorReason } from "@/lib/db-error-reason";
import {
  enqueueAndRunMeetingNotesJob,
  type MeetingNotesJobSupabase,
  type MeetingNotesMode,
} from "@/lib/meeting-notes-job-worker";
import {
  assertPaidAiTextUsageAllowed,
  type PaidAiGuardSupabase,
} from "@/lib/paid-ai-guard";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

export type GenerateMeetingNotesForTranscriptInput = {
  walkthroughId: string;
  transcriptId: string;
  mode?: MeetingNotesMode;
  regenerate?: boolean;
  generationNonce?: string;
};

export type GenerateMeetingNotesForTranscriptResult =
  | {
      ok: true;
      meetingNotesJobId: string;
      meetingNotesStatus:
        | "queued"
        | "running"
        | "retrying"
        | "succeeded"
        | "failed"
        | "canceled"
        | "superseded";
      reused: boolean;
      insightId?: string;
      actionItemCount?: number;
      failureReason?: string;
    }
  | { ok: false; reason: string };

export async function generateMeetingNotesForTranscriptAction(
  input: GenerateMeetingNotesForTranscriptInput,
): Promise<GenerateMeetingNotesForTranscriptResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId || !input.transcriptId) {
    return { ok: false, reason: "Missing transcript reference." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Transcript not found." };

  const { data: transcript, error: transcriptErr } = await supabase
    .from("transcripts")
    .select("id,walkthrough_id,recording_id,storage_path,kind,revision")
    .eq("id", input.transcriptId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (transcriptErr || !transcript) {
    return { ok: false, reason: "Transcript not found." };
  }
  if (transcript.kind !== "cleaned") {
    return { ok: false, reason: "Meeting notes require a cleaned transcript." };
  }
  if (!transcript.storage_path) {
    return { ok: false, reason: "Transcript text is not available yet." };
  }

  const { data: transcriptBlob, error: downloadErr } = await supabase.storage
    .from("walkthrough-assets")
    .download(transcript.storage_path);
  if (downloadErr || !transcriptBlob) {
    return {
      ok: false,
      reason: dbErrorReason(downloadErr, "Couldn’t read the transcript. Try again."),
    };
  }

  const transcriptText = await transcriptBlob.text();
  if (!transcriptText.trim()) {
    return { ok: false, reason: "Transcript text is blank." };
  }

  const mode = input.mode ?? "auto";
  const paidAiUsage = await assertPaidAiTextUsageAllowed({
    supabase: supabase as unknown as PaidAiGuardSupabase,
    ownerId: user.id,
    feature: "meeting_notes",
    mode,
    requestedCharacters: transcriptText.length,
  });
  if (!paidAiUsage.ok) return paidAiUsage;

  const generationNonce =
    input.regenerate === true
      ? (input.generationNonce ?? randomUUID())
      : (input.generationNonce ?? null);
  const aiSupabase = createSupabaseAdminClient();
  const result = await enqueueAndRunMeetingNotesJob({
    supabase: aiSupabase as unknown as MeetingNotesJobSupabase,
    ownerId: user.id,
    organizationId: access.organizationId,
    walkthroughId: access.walkthroughId,
    recordingId: transcript.recording_id,
    transcriptId: transcript.id,
    transcriptText,
    transcriptRevision: Number(transcript.revision ?? 1),
    providerProfile: mode,
    workerId: `meeting-notes-action:${user.id}`,
    generationNonce,
  });
  if (!result.ok) return { ok: false, reason: result.reason };

  revalidatePath(`/walkthroughs/${access.walkthroughId}`);
  return {
    ok: true,
    meetingNotesJobId: result.job.id,
    meetingNotesStatus: result.execution ? "succeeded" : result.job.status,
    reused: result.reused,
    insightId: result.execution?.insightId,
    actionItemCount: result.execution?.actionItemCount,
    failureReason: result.failureReason,
  };
}
