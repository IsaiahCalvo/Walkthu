"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  normalizeTranscriptCues,
  textFromTranscriptCues,
  type MeetingDocumentJson,
  type MeetingIntelligence,
  type TranscriptCue,
} from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  canUseCloudTranscription,
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  type BillingPlanId,
} from "@/lib/account-plan";
import { createClient } from "@/utils/supabase/server";
import { claimAiJob, enqueueAiJob } from "@/lib/ai-job-repository";
import {
  assertPaidAiUsageAllowed,
  isCloudAiEnabled,
  type PaidAiGuardSupabase,
} from "@/lib/paid-ai-guard";
import { assertSafeTipTapContent } from "@/lib/tiptap-content-security";
import {
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "@/lib/transcription-job-worker";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { deriveTranscriptCorrectionCandidates } from "@/lib/transcript-cleanup";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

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
  | { ok: false; reason: string };

export async function transcribeWalkthroughAudioAction(
  input: TranscribeWalkthroughAudioInput,
): Promise<TranscribeWalkthroughAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId || !input.recordingId) {
    return { ok: false, reason: "Missing walkthrough or recording reference." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Recording not found." };

  const { data: recording, error: recordingErr } = await supabase
    .from("audio_recordings")
    .select(
      "id, walkthrough_id, storage_path, ended_at, duration_ms, updated_at",
    )
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (recordingErr || !recording) {
    return { ok: false, reason: "Recording not found." };
  }
  if (!recording.ended_at) {
    return { ok: false, reason: "Stop recording before transcribing." };
  }

  const requestedMode = input.mode ?? "auto";
  if (
    requestedMode === "cloud" &&
    !canUseCloudTranscription(user.accountPlan)
  ) {
    return {
      ok: false,
      reason: "Cloud transcription is not available on this account.",
    };
  }
  const estimatedSeconds = Math.max(
    1,
    Math.ceil(Number(recording.duration_ms ?? 0) / 1000),
  );
  let effectiveMode = requestedMode;
  let autoCloudUnavailable: { ok: false; reason: string } | null = null;
  if (requestedMode === "cloud") {
    const usage = await assertCloudTranscriptionUsageAvailable({
      userId: user.id,
      billingPlanId: user.billingPlanId,
      requestedSeconds: estimatedSeconds,
    });
    if (!usage.ok) return usage;
  } else if (requestedMode === "auto" && !isCloudAiEnabled(process.env)) {
    // Cloud AI is off on this server: Auto means the local model, not an
    // error from the paid-AI check below.
    effectiveMode = "offline";
  } else if (requestedMode === "auto") {
    const usage = await assertCloudTranscriptionUsageAvailable({
      userId: user.id,
      billingPlanId: user.billingPlanId,
      requestedSeconds: estimatedSeconds,
    });
    if (!usage.ok) {
      effectiveMode = "offline";
      autoCloudUnavailable = usage;
    }
  }
  const paidAiUsage = await assertPaidAiUsageAllowed({
    supabase: supabase as unknown as PaidAiGuardSupabase,
    ownerId: user.id,
    feature: "cloud_transcription",
    mode: effectiveMode,
    requestedSeconds: estimatedSeconds,
  });
  if (!paidAiUsage.ok) return paidAiUsage;

  const aiSupabase = createSupabaseAdminClient();
  const enqueue = await enqueueAiJob({
    supabase: aiSupabase,
    ownerId: user.id,
    walkthroughId: access.walkthroughId,
    surface: "transcription",
    source: {
      table: "audio_recordings",
      id: recording.id,
      hash: [
        recording.storage_path ?? "missing-storage",
        recording.duration_ms ?? "unknown-duration",
        recording.ended_at ?? "open-recording",
        recording.updated_at ?? "unknown-updated-at",
      ].join(":"),
      updatedAt: recording.updated_at,
    },
    provider: {
      profile: effectiveMode,
    },
    target: {
      table: "transcripts",
      kind: "raw_and_cleaned",
    },
    maxAttempts: effectiveMode === "offline" ? 2 : 3,
    metadata: {
      requestedMode,
      effectiveMode,
      estimatedSeconds,
    },
  });
  if (!enqueue.ok) return enqueue;

  if (enqueue.reused) {
    return {
      ok: false,
      reason:
        enqueue.job.status === "succeeded"
          ? "Transcription is already complete."
          : "Transcription is already in progress.",
    };
  }

  const claimed = await claimAiJob({
    supabase: aiSupabase,
    workerId: `transcription-action:${user.id}`,
    jobId: enqueue.job.id,
  });
  if (!claimed.ok) return claimed;

  const result = await executeTranscriptionJob({
    supabase: aiSupabase as unknown as TranscriptionJobSupabase,
    job: claimed.job,
    attemptId: claimed.attempt.id,
    ownerId: user.id,
    walkthroughId: access.walkthroughId,
    recording,
    effectiveMode,
    estimatedSeconds,
    autoCloudUnavailableReason: autoCloudUnavailable?.reason ?? null,
  });
  if (!result.ok) return result;

  revalidatePath(`/walkthroughs/${access.walkthroughId}`);
  return result;
}

export type UpdateTranscriptCuesInput = {
  walkthroughId: string;
  transcriptId: string;
  expectedRevision: number;
  cues: TranscriptCue[];
  isRetry?: boolean;
};
export type UpdateTranscriptCuesResult =
  {
    ok: true;
    text: string;
    revision: number;
    storagePath: string;
    updatedAt: string;
  }
  | { ok: false; reason: string };

export type SaveTranscriptCorrectionsForFutureResult =
  | (Extract<UpdateTranscriptCuesResult, { ok: true }> & {
      savedCorrectionCount: number;
    })
  | { ok: false; reason: string };

export async function updateTranscriptCuesAction(
  input: UpdateTranscriptCuesInput,
): Promise<UpdateTranscriptCuesResult> {
  const result = await commitTranscriptCueEdit(input, false);
  if (!result.ok) return result;
  return {
    ok: true,
    text: result.text,
    revision: result.revision,
    storagePath: result.storagePath,
    updatedAt: result.updatedAt,
  };
}

export async function saveTranscriptCorrectionsForFutureAction(
  input: UpdateTranscriptCuesInput,
): Promise<SaveTranscriptCorrectionsForFutureResult> {
  return commitTranscriptCueEdit(input, true);
}

async function commitTranscriptCueEdit(
  input: UpdateTranscriptCuesInput,
  saveCorrectionsForFuture: boolean,
): Promise<SaveTranscriptCorrectionsForFutureResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (
    !input.walkthroughId ||
    !input.transcriptId ||
    !Number.isInteger(input.expectedRevision) ||
    input.expectedRevision < 1
  ) {
    return { ok: false, reason: "Missing transcript reference." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Transcript not found." };

  const cues = normalizeTranscriptCues(input.cues);
  if (cues.length === 0)
    return { ok: false, reason: "Transcript cannot be blank." };
  const text = textFromTranscriptCues(cues);
  if (text.length > 200_000)
    return { ok: false, reason: "Transcript is too long." };

  const { data: transcript, error: transcriptErr } = await supabase
    .from("transcripts")
    .select(
      "id,walkthrough_id,recording_id,storage_path,revision,kind,updated_at,edit_source",
    )
    .eq("id", input.transcriptId)
    .eq("walkthrough_id", access.walkthroughId)
    .eq("is_current", true)
    .is("deleted_at", null)
    .is("stale_at", null)
    .is("superseded_at", null)
    .maybeSingle();
  if (transcriptErr || !transcript) {
    return { ok: false, reason: "Transcript not found." };
  }
  if (Number(transcript.revision ?? 1) !== input.expectedRevision) {
    if (input.isRetry) {
      const reconciled = await reconcileRetriedTranscriptEdit({
        supabase,
        userId: user.id,
        walkthroughId: access.walkthroughId,
        transcriptId: input.transcriptId,
        expectedRevision: input.expectedRevision,
        cues,
        text,
        saveCorrectionsForFuture,
        transcript,
      });
      if (reconciled) {
        revalidatePath(`/walkthroughs/${access.walkthroughId}`);
        return reconciled;
      }
    }
    return {
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    };
  }
  if (saveCorrectionsForFuture && transcript.kind !== "cleaned") {
    return {
      ok: false,
      reason: "Only polished transcripts can save future corrections.",
    };
  }

  let corrections: ReturnType<typeof deriveTranscriptCorrectionCandidates> = [];
  if (saveCorrectionsForFuture) {
    const { data: currentCueRows, error: currentCuesError } = await supabase
      .from("transcript_cues")
      .select("cue_index,start_ms,end_ms,text")
      .eq("transcript_id", input.transcriptId)
      .eq("walkthrough_id", access.walkthroughId)
      .is("deleted_at", null)
      .order("cue_index", { ascending: true });
    if (currentCuesError || !Array.isArray(currentCueRows)) {
      return { ok: false, reason: "Could not read the current transcript." };
    }
    const originalCues = normalizeTranscriptCues(
      currentCueRows.map((row) => ({
        startMs: Number(row.start_ms),
        endMs: Number(row.end_ms),
        text: typeof row.text === "string" ? row.text : "",
      })),
    );
    corrections = deriveTranscriptCorrectionCandidates({
      original: originalCues,
      edited: cues,
    });
    if (corrections.length === 0) {
      return {
        ok: false,
        reason: "Make a word or phrase correction before saving it for future transcripts.",
      };
    }
  }

  const nextRevision = input.expectedRevision + 1;
  const storagePath = [
    user.id,
    "walkthroughs",
    access.walkthroughId,
    "transcripts",
    transcript.recording_id ?? "unlinked",
    input.transcriptId,
    `r${nextRevision}-${randomUUID()}.txt`,
  ].join("/");
  const adminSupabase = createSupabaseAdminClient();
  const upload = await adminSupabase.storage
    .from("walkthrough-assets")
    .upload(
      storagePath,
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      {
        contentType: "text/plain;charset=utf-8",
        upsert: false,
      },
    );
  if (upload.error) {
    return { ok: false, reason: "Could not save transcript." };
  }

  const { data: committed, error: commitError } = await adminSupabase.rpc(
    saveCorrectionsForFuture
      ? "commit_transcript_cue_edit_with_cleanup_rules"
      : "commit_transcript_cue_edit",
    {
      p_actor_id: user.id,
      p_walkthrough_id: access.walkthroughId,
      p_transcript_id: input.transcriptId,
      p_expected_revision: input.expectedRevision,
      p_storage_path: storagePath,
      p_cues: cues.map((cue, cueIndex) => ({ ...cue, cueIndex })),
      ...(saveCorrectionsForFuture
        ? { p_corrections: corrections }
        : {}),
    },
  );
  let commit = Array.isArray(committed) ? committed[0] : committed;
  if (commitError || !commit) {
    // PostgREST uses an empty code for network failures. In that case the RPC
    // may have committed before its response was lost, so deleting this path
    // could remove the newly canonical transcript object.
    if (!commitError?.code) {
      const { data: reconciled } = await adminSupabase
        .from("transcripts")
        .select("revision,storage_path,updated_at")
        .eq("id", input.transcriptId)
        .eq("walkthrough_id", access.walkthroughId)
        .maybeSingle();
      if (
        reconciled?.storage_path === storagePath &&
        Number(reconciled.revision) === nextRevision
      ) {
        commit = reconciled;
      }
    }
    if (!commit && commitError?.code) {
      await removeTranscriptObjectBestEffort(adminSupabase, storagePath);
    }
    if (!commit) {
      const isConflict =
        isRevisionConflictCode(commitError?.code) ||
        commitError?.message?.includes("revision conflict");
      if (isConflict && input.isRetry) {
        const { data: latestTranscript } = await supabase
          .from("transcripts")
          .select(
            "id,walkthrough_id,recording_id,storage_path,revision,kind,updated_at,edit_source",
          )
          .eq("id", input.transcriptId)
          .eq("walkthrough_id", access.walkthroughId)
          .eq("is_current", true)
          .is("deleted_at", null)
          .is("stale_at", null)
          .is("superseded_at", null)
          .maybeSingle();
        if (latestTranscript) {
          const reconciled = await reconcileRetriedTranscriptEdit({
            supabase,
            userId: user.id,
            walkthroughId: access.walkthroughId,
            transcriptId: input.transcriptId,
            expectedRevision: input.expectedRevision,
            cues,
            text,
            saveCorrectionsForFuture,
            transcript: latestTranscript,
          });
          if (reconciled) {
            revalidatePath(`/walkthroughs/${access.walkthroughId}`);
            return reconciled;
          }
        }
      }
      return {
        ok: false,
        reason: isConflict
          ? "Transcript changed. Refresh and try again."
          : "Could not save transcript.",
      };
    }
  }
  await removeTranscriptObjectBestEffort(
    adminSupabase,
    String(transcript.storage_path),
  );

  revalidatePath(`/walkthroughs/${access.walkthroughId}`);
  return {
    ok: true,
    text,
    revision: Number(commit.revision),
    storagePath: String(commit.storage_path),
    updatedAt: String(commit.updated_at),
    savedCorrectionCount: saveCorrectionsForFuture
      ? Number(commit.saved_correction_count ?? corrections.length)
      : 0,
  };
}

async function reconcileRetriedTranscriptEdit(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  walkthroughId: string;
  transcriptId: string;
  expectedRevision: number;
  cues: TranscriptCue[];
  text: string;
  saveCorrectionsForFuture: boolean;
  transcript: {
    revision?: unknown;
    kind?: unknown;
    storage_path?: unknown;
    updated_at?: unknown;
    edit_source?: unknown;
  };
}): Promise<Extract<SaveTranscriptCorrectionsForFutureResult, { ok: true }> | null> {
  const {
    supabase,
    userId,
    walkthroughId,
    transcriptId,
    expectedRevision,
    cues,
    text,
    saveCorrectionsForFuture,
    transcript,
  } = input;

  if (saveCorrectionsForFuture && transcript.kind !== "cleaned") {
    return null;
  }
  const currentRevision = Number(transcript.revision ?? 1);
  const expectedNextRevision = expectedRevision + 1;
  if (currentRevision !== expectedNextRevision) {
    return null;
  }
  if (
    transcript.edit_source !== undefined &&
    transcript.edit_source !== "user"
  ) {
    return null;
  }
  const storagePath =
    typeof transcript.storage_path === "string" ? transcript.storage_path : "";
  const expectedActorPrefix = `${userId}/walkthroughs/${walkthroughId}/transcripts/`;
  const expectedRevisionMarker = `/${transcriptId}/r${expectedNextRevision}-`;
  if (
    !storagePath.startsWith(expectedActorPrefix) ||
    !storagePath.includes(expectedRevisionMarker)
  ) {
    return null;
  }

  let includeSpeaker = true;
  const firstCueRead = await supabase
    .from("transcript_cues")
    .select("cue_index,start_ms,end_ms,text,speaker")
    .eq("transcript_id", transcriptId)
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("cue_index", { ascending: true });
  let storedCueRows: Array<Record<string, unknown>> | null =
    firstCueRead.data as Array<Record<string, unknown>> | null;
  let storedCuesError: unknown = firstCueRead.error;
  if ((storedCuesError as { code?: unknown } | null)?.code === "42703") {
    includeSpeaker = false;
    const fallbackCueRead = await supabase
      .from("transcript_cues")
      .select("cue_index,start_ms,end_ms,text")
      .eq("transcript_id", transcriptId)
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("cue_index", { ascending: true });
    storedCueRows = fallbackCueRead.data as Array<Record<string, unknown>> | null;
    storedCuesError = fallbackCueRead.error;
  }
  if (
    storedCuesError ||
    !Array.isArray(storedCueRows) ||
    storedCueRows.length === 0
  ) {
    return null;
  }

  const storedCues = normalizeTranscriptCues(
    storedCueRows.map((row: Record<string, unknown>) => ({
      startMs: Number(row.start_ms),
      endMs: Number(row.end_ms),
      text: typeof row.text === "string" ? row.text : "",
      ...(includeSpeaker && typeof row.speaker === "string"
        ? { speaker: row.speaker }
        : {}),
    })),
  );
  if (!transcriptCuesEqual(storedCues, cues, { compareSpeaker: includeSpeaker })) {
    return null;
  }

  const updatedAt =
    typeof transcript.updated_at === "string" && transcript.updated_at
      ? transcript.updated_at
      : new Date().toISOString();
  return {
    ok: true,
    text,
    revision: currentRevision,
    storagePath,
    updatedAt,
    savedCorrectionCount: 0,
  };
}

function transcriptCuesEqual(
  stored: readonly TranscriptCue[],
  draft: readonly TranscriptCue[],
  options: { compareSpeaker: boolean },
): boolean {
  if (stored.length !== draft.length) return false;
  for (let i = 0; i < stored.length; i += 1) {
    const left = stored[i];
    const right = draft[i];
    if (
      left.startMs !== right.startMs ||
      left.endMs !== right.endMs ||
      left.text !== right.text
    ) {
      return false;
    }
    if (options.compareSpeaker) {
      const leftSpeaker = (left.speaker ?? "").trim().slice(0, 100);
      const rightSpeaker = (right.speaker ?? "").trim().slice(0, 100);
      if (leftSpeaker !== rightSpeaker) return false;
    }
  }
  return true;
}

async function removeTranscriptObjectBestEffort(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  storagePath: string,
) {
  try {
    await supabase.storage.from("walkthrough-assets").remove([storagePath]);
  } catch {
    // Cleanup cannot change committed DB state; preserve the safe save result.
  }
}

export type UpdateMeetingNotesDocumentInput = {
  walkthroughId: string;
  insightId: string;
  documentJson: MeetingDocumentJson;
  expectedUpdatedAt?: string;
  isRetry?: boolean;
};
export type UpdateMeetingNotesDocumentResult =
  | { ok: true; documentJson: MeetingDocumentJson; updatedAt: string }
  | { ok: false; reason: string; conflict?: boolean };

const MEETING_NOTES_CONFLICT_REASON =
  "Summary changed. Refresh and try again.";

export async function updateMeetingNotesDocumentAction(
  input: UpdateMeetingNotesDocumentInput,
): Promise<UpdateMeetingNotesDocumentResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!input.walkthroughId || !input.insightId) {
    return { ok: false, reason: "Missing meeting notes reference." };
  }
  const expectedUpdatedAt =
    typeof input.expectedUpdatedAt === "string"
      ? input.expectedUpdatedAt.trim()
      : "";
  if (
    input.expectedUpdatedAt !== undefined &&
    (!expectedUpdatedAt || !Number.isFinite(Date.parse(expectedUpdatedAt)))
  ) {
    return { ok: false, reason: "Invalid meeting notes version." };
  }
  if (!isMeetingDocumentJson(input.documentJson)) {
    return { ok: false, reason: "Meeting notes document is invalid." };
  }
  const contentSecurity = assertSafeTipTapContent(input.documentJson);
  if (!contentSecurity.ok) return contentSecurity;
  const serialized = JSON.stringify(input.documentJson);
  if (serialized.length > 1_000_000) {
    return { ok: false, reason: "Meeting notes document is too large." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Meeting notes not found." };

  const now = new Date().toISOString();
  let updateQuery = supabase
    .from("transcript_insights")
    .update({ document_json: input.documentJson, updated_at: now })
    .eq("id", input.insightId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  if (expectedUpdatedAt) {
    updateQuery = updateQuery.eq("updated_at", expectedUpdatedAt);
  }
  const { data, error } = await updateQuery
    .select("document_json,updated_at")
    .maybeSingle();
  if (error) {
    return { ok: false, reason: "Could not save meeting notes." };
  }
  if (!data) {
    if (!expectedUpdatedAt) {
      return { ok: false, reason: "Meeting notes not found." };
    }
    return reconcileOrConflictMeetingNotesEdit({
      supabase,
      walkthroughId: access.walkthroughId,
      insightId: input.insightId,
      expectedUpdatedAt,
      documentJson: input.documentJson,
      isRetry: input.isRetry === true,
    });
  }

  revalidatePath(`/walkthroughs/${access.walkthroughId}`);
  return {
    ok: true,
    documentJson: isMeetingDocumentJson(data.document_json)
      ? data.document_json
      : input.documentJson,
    updatedAt: data.updated_at ?? now,
  };
}

async function reconcileOrConflictMeetingNotesEdit(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  walkthroughId: string;
  insightId: string;
  expectedUpdatedAt: string;
  documentJson: MeetingDocumentJson;
  isRetry: boolean;
}): Promise<UpdateMeetingNotesDocumentResult> {
  const { data: latest, error: latestError } = await input.supabase
    .from("transcript_insights")
    .select("document_json,updated_at,superseded_at")
    .eq("id", input.insightId)
    .eq("walkthrough_id", input.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (latestError) {
    return { ok: false, reason: "Could not save meeting notes." };
  }
  if (!latest) {
    return { ok: false, reason: "Meeting notes not found." };
  }

  const latestUpdatedAt =
    typeof latest.updated_at === "string" ? latest.updated_at : "";
  const latestMs = Date.parse(latestUpdatedAt);
  const expectedMs = Date.parse(input.expectedUpdatedAt);
  if (
    input.isRetry &&
    latest.superseded_at == null &&
    latestUpdatedAt &&
    latestUpdatedAt !== input.expectedUpdatedAt &&
    Number.isFinite(latestMs) &&
    Number.isFinite(expectedMs) &&
    latestMs >= expectedMs &&
    isMeetingDocumentJson(latest.document_json) &&
    canonicalJsonEqual(latest.document_json, input.documentJson)
  ) {
    revalidatePath(`/walkthroughs/${input.walkthroughId}`);
    return {
      ok: true,
      documentJson: latest.document_json,
      updatedAt: latestUpdatedAt,
    };
  }

  return {
    ok: false,
    conflict: true,
    reason: MEETING_NOTES_CONFLICT_REASON,
  };
}

function canonicalJsonEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!canonicalJsonEqual(left[i], right[i])) return false;
    }
    return true;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter(
    (key) => leftRecord[key] !== undefined,
  );
  const rightKeys = Object.keys(rightRecord).filter(
    (key) => rightRecord[key] !== undefined,
  );
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!Object.prototype.hasOwnProperty.call(rightRecord, key)) return false;
    if (!canonicalJsonEqual(leftRecord[key], rightRecord[key])) return false;
  }
  return true;
}

function isMeetingDocumentJson(raw: unknown): raw is MeetingDocumentJson {
  if (!raw || typeof raw !== "object") return false;
  const record = raw as Record<string, unknown>;
  return record.type === "doc" && Array.isArray(record.content);
}

async function assertCloudTranscriptionUsageAvailable(input: {
  userId: string;
  billingPlanId: BillingPlanId;
  requestedSeconds: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const maxPerTranscription = maxCloudTranscriptionSecondsForBillingPlan(
    input.billingPlanId,
  );
  if (
    maxPerTranscription !== null &&
    input.requestedSeconds > maxPerTranscription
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
  if (monthlyLimit === null) return { ok: true };
  if (monthlyLimit <= 0) {
    return {
      ok: false,
      reason: "Cloud transcription is not included on this plan.",
    };
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", input.userId)
    .eq("feature", "cloud_transcription")
    .gte("created_at", monthStart.toISOString());
  if (error) {
    return { ok: false, reason: error.message };
  }
  const countLimit = includedCloudTranscriptionCountForBillingPlan(
    input.billingPlanId,
  );
  if (countLimit !== null && (data ?? []).length >= countLimit) {
    return {
      ok: false,
      reason: `Free accounts include ${countLimit} cloud transcriptions total.`,
    };
  }
  const usedSeconds = (data ?? []).reduce(
    (sum: number, row: { quantity: number | null }) =>
      sum + Number(row.quantity ?? 0),
    0,
  );
  if (usedSeconds + input.requestedSeconds > monthlyLimit) {
    return {
      ok: false,
      reason: "Monthly cloud transcription limit reached for this plan.",
    };
  }
  return { ok: true };
}
