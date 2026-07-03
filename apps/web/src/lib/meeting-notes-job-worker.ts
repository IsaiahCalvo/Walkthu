import "server-only";

import { createHash } from "node:crypto";
import {
  buildMeetingDocumentJson,
  type MeetingIntelligence,
} from "@walkthrough/shared";
import {
  claimAiJob,
  completeAiJobAttempt,
  enqueueAiJob,
  failAiJobAttempt,
  type AiJobRecord,
} from "@/lib/ai-job-repository";
import { recordBillingUsageEvent } from "@/lib/billing-usage-events";
import { assertSafeTipTapContent } from "@/lib/tiptap-content-security";

export type MeetingNotesMode = "auto" | "offline" | "cloud";

export type ExecuteMeetingNotesJobInput = {
  supabase: MeetingNotesJobSupabase;
  job: AiJobRecord;
  attemptId: string;
  ownerId: string;
  walkthroughId: string;
  recordingId: string | null;
  transcriptId: string;
  transcriptText: string;
  transcriptRevision: number;
  providerProfile: MeetingNotesMode;
};

export type ExecuteMeetingNotesJobDependencies = {
  generateMeetingIntelligence?: (input: {
    transcript: string;
    mode: MeetingNotesMode;
  }) => Promise<{
    provider: "offline" | "cloud" | "fallback";
    model: string | null;
    insight: MeetingIntelligence;
    rawOutput: unknown;
  }>;
  now?: () => Date;
};

export type MeetingNotesJobExecutionResult =
  | {
      ok: true;
      insightId: string;
      actionItems: Array<{
        id: string;
        title: string;
        status: "open";
        createdAt: string;
      }>;
      actionItemCount: number;
      insight: MeetingIntelligence;
      insightProvider: "offline" | "cloud" | "fallback";
      insightModel: string | null;
      aiJobId: string;
      aiJobStatus: "succeeded";
      sourceHash: string;
    }
  | { ok: false; reason: string; job?: AiJobRecord };

export type EnqueueAndRunMeetingNotesJobInput = {
  supabase: MeetingNotesJobSupabase;
  ownerId: string;
  organizationId?: string | null;
  walkthroughId: string;
  recordingId: string | null;
  transcriptId: string;
  transcriptText: string;
  transcriptRevision?: number | null;
  providerProfile: MeetingNotesMode;
  parentJobId?: string | null;
  workerId: string;
  generationNonce?: string | null;
  dependencies?: ExecuteMeetingNotesJobDependencies;
};

export type EnqueueAndRunMeetingNotesJobResult =
  | {
      ok: true;
      job: AiJobRecord;
      reused: boolean;
      execution: Extract<MeetingNotesJobExecutionResult, { ok: true }> | null;
      failureReason?: string;
    }
  | { ok: false; reason: string; job?: AiJobRecord };

export function buildMeetingNotesSourceHash(transcriptText: string): string {
  return createHash("sha256").update(transcriptText).digest("hex");
}

export async function enqueueAndRunMeetingNotesJob(
  input: EnqueueAndRunMeetingNotesJobInput,
): Promise<EnqueueAndRunMeetingNotesJobResult> {
  const transcriptRevision = Math.max(1, input.transcriptRevision ?? 1);
  const sourceHash = buildMeetingNotesSourceHash(input.transcriptText);
  const enqueue = await enqueueAiJob({
    supabase: input.supabase,
    ownerId: input.ownerId,
    organizationId: input.organizationId ?? null,
    walkthroughId: input.walkthroughId,
    surface: "meeting_notes",
    parentJobId: input.parentJobId ?? null,
    source: {
      table: "transcripts",
      id: input.transcriptId,
      hash: sourceHash,
      revision: transcriptRevision,
    },
    provider: {
      profile: input.providerProfile,
    },
    target: {
      table: "transcript_insights",
      kind: "meeting_notes",
    },
    generationNonce: input.generationNonce ?? null,
  });
  if (!enqueue.ok) return enqueue;

  if (enqueue.reused && enqueue.job.status !== "queued") {
    return {
      ok: true,
      job: enqueue.job,
      reused: true,
      execution: null,
    };
  }

  const claim = await claimAiJob({
    supabase: input.supabase,
    workerId: input.workerId,
    jobId: enqueue.job.id,
  });
  if (!claim.ok) {
    return {
      ok: true,
      job: enqueue.job,
      reused: enqueue.reused,
      execution: null,
      failureReason: claim.reason,
    };
  }

  const execution = await executeMeetingNotesJob(
    {
      supabase: input.supabase,
      job: claim.job,
      attemptId: claim.attempt.id,
      ownerId: input.ownerId,
      walkthroughId: input.walkthroughId,
      recordingId: input.recordingId,
      transcriptId: input.transcriptId,
      transcriptText: input.transcriptText,
      transcriptRevision,
      providerProfile: input.providerProfile,
    },
    input.dependencies,
  );
  if (!execution.ok) {
    return {
      ok: true,
      job: execution.job ?? claim.job,
      reused: enqueue.reused,
      execution: null,
      failureReason: execution.reason,
    };
  }

  return {
    ok: true,
    job: claim.job,
    reused: enqueue.reused,
    execution,
  };
}

export async function executeMeetingNotesJob(
  input: ExecuteMeetingNotesJobInput,
  dependencies: ExecuteMeetingNotesJobDependencies = {},
): Promise<MeetingNotesJobExecutionResult> {
  const generateMeetingIntelligence =
    dependencies.generateMeetingIntelligence ?? defaultGenerateMeetingIntelligence;
  const now = (dependencies.now ?? (() => new Date()))().toISOString();
  const sourceHash = buildMeetingNotesSourceHash(input.transcriptText);

  let meeting: Awaited<ReturnType<NonNullable<ExecuteMeetingNotesJobDependencies["generateMeetingIntelligence"]>>>;
  try {
    meeting = await generateMeetingIntelligence({
      transcript: input.transcriptText,
      mode: input.providerProfile,
    });
  } catch (error) {
    return failMeetingNotesJob(input, {
      reason: error instanceof Error ? error.message : "Meeting notes failed.",
      errorCode: "unknown",
    });
  }

  // The AI documentJson is transcript-influenced (speaker cues are
  // prompt-injectable), so run it through the same image-src allowlist the
  // human-edit path uses. On rejection, fall back to the section-built doc
  // rather than persisting an untrusted external/data/signed image URL.
  const documentSafety = assertSafeTipTapContent(meeting.insight.documentJson);
  const safeDocumentJson = documentSafety.ok
    ? meeting.insight.documentJson
    : buildMeetingDocumentJson(meeting.insight.sections);
  if (!documentSafety.ok) {
    console.warn(
      "[meeting-notes] AI documentJson rejected by content policy; using section-built fallback",
      { reason: documentSafety.reason },
    );
  }

  const insightId = stableUuid(`${input.job.id}:meeting-notes:${input.transcriptId}`);
  const actionItems = meeting.insight.actionItems.map((item, index) => ({
    id: stableUuid(`${input.job.id}:action:${index}:${titleForActionItem(item)}`),
    title: titleForActionItem(item),
    status: "open" as const,
    createdAt: now,
  }));

  const { error: insightErr } = await input.supabase
    .from("transcript_insights")
    .upsert(
      {
        id: insightId,
        owner_id: input.ownerId,
        walkthrough_id: input.walkthroughId,
        recording_id: input.recordingId,
        transcript_id: input.transcriptId,
        provider: meeting.provider,
        model: meeting.model,
        summary: meeting.insight.summary,
        talking_points: meeting.insight.talkingPoints,
        sections: meeting.insight.sections,
        next_steps: meeting.insight.nextSteps,
        document_json: safeDocumentJson,
        raw_output: meeting.rawOutput,
        generation_job_id: input.job.id,
        source_transcript_id: input.transcriptId,
        source_transcript_revision: input.transcriptRevision,
        source_hash: sourceHash,
        provider_profile: input.providerProfile,
        is_current: true,
        stale_at: null,
        superseded_at: null,
        deleted_at: null,
      },
      { onConflict: "id" },
    );
  if (insightErr) {
    return failMeetingNotesJob(input, {
      reason: insightErr.message,
      errorCode: "unknown",
      });
  }

  await input.supabase
    .from("transcript_insights")
    .update({ is_current: false, superseded_at: now })
    .eq("owner_id", input.ownerId)
    .eq("source_transcript_id", input.transcriptId)
    .neq("id", insightId)
    .is("deleted_at", null)
    .is("superseded_at", null);

  await input.supabase
    .from("action_items")
    .update({ deleted_at: now })
    .eq("owner_id", input.ownerId)
    .eq("transcript_id", input.transcriptId)
    .is("deleted_at", null);

  if (actionItems.length > 0) {
    const { error: actionErr } = await input.supabase.from("action_items").upsert(
      actionItems.map((item) => ({
        id: item.id,
        owner_id: input.ownerId,
        walkthrough_id: input.walkthroughId,
        transcript_id: input.transcriptId,
        title: item.title,
        status: item.status,
        deleted_at: null,
      })),
      { onConflict: "id" },
    );
    if (actionErr) {
      return failMeetingNotesJob(input, {
        reason: actionErr.message,
        errorCode: "unknown",
      });
    }
  }

  const completedJob = await completeAiJobAttempt({
    supabase: input.supabase,
    job: input.job,
    attemptId: input.attemptId,
    ownerId: input.ownerId,
    result: {
      meetingNotesId: insightId,
      actionItemCount: actionItems.length,
      sourceTranscriptId: input.transcriptId,
      sourceTranscriptRevision: input.transcriptRevision,
      sourceHash,
      insightProvider: meeting.provider,
      insightModel: meeting.model,
    },
  });
  if (!completedJob.ok) return completedJob;

  if (meeting.provider === "cloud") {
    const usage = await recordBillingUsageEvent({
      supabase: input.supabase,
      userId: input.ownerId,
      organizationId: input.job.organizationId,
      feature: "meeting_notes",
      quantity: input.transcriptText.length,
      unit: "characters",
      sourceId: input.transcriptId,
      sourceTable: "transcripts",
      aiJobId: completedJob.job.id,
      providerName: meeting.provider,
      providerModel: meeting.model,
      providerProfile: input.providerProfile,
      metadata: {
        walkthroughId: input.walkthroughId,
        recordingId: input.recordingId,
        sourceHash,
        sourceTranscriptRevision: input.transcriptRevision,
      },
    });
    if (!usage.ok) {
      console.warn("[billing_usage_events] meeting notes insert failed", usage.reason);
    }
  }

  return {
    ok: true,
    insightId,
    actionItems,
    actionItemCount: actionItems.length,
    insight: meeting.insight,
    insightProvider: meeting.provider,
    insightModel: meeting.model,
    aiJobId: completedJob.job.id,
    aiJobStatus: "succeeded",
    sourceHash,
  };
}

async function failMeetingNotesJob(
  input: ExecuteMeetingNotesJobInput,
  failure: { reason: string; errorCode: string },
): Promise<{ ok: false; reason: string; job?: AiJobRecord }> {
  const failed = await failAiJobAttempt({
    supabase: input.supabase,
    job: input.job,
    attemptId: input.attemptId,
    ownerId: input.ownerId,
    errorCode: failure.errorCode,
    errorMessage: failure.reason,
  });
  if (!failed.ok) return failed;
  return { ok: false, reason: failure.reason, job: failed.job };
}

async function defaultGenerateMeetingIntelligence(input: {
  transcript: string;
  mode: MeetingNotesMode;
}) {
  const { generateMeetingIntelligence } = await import(
    "@/lib/meeting-intelligence-server"
  );
  return generateMeetingIntelligence(input);
}

function titleForActionItem(item: {
  owner: string | null;
  title: string;
  due: string | null;
}): string {
  const owner = item.owner ? `${item.owner}: ` : "";
  const due = item.due ? ` (${item.due})` : "";
  return `${owner}${item.title}${due}`;
}

function stableUuid(input: string): string {
  const hex = createHash("sha256").update(input).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

export type MeetingNotesJobSupabase = {
  from: (table: string) => MeetingNotesJobTableBuilder;
  rpc?: (functionName: string, args: Record<string, unknown>) => unknown;
};

type MeetingNotesJobTableBuilder = {
  select: (columns: string) => MeetingNotesJobQueryBuilder;
  insert: (row: Record<string, unknown>) => MeetingNotesJobQueryBuilder;
  update: (row: Record<string, unknown>) => MeetingNotesJobQueryBuilder;
  upsert: (
    row: unknown,
    options?: Record<string, unknown>,
  ) => MeetingNotesJobQueryBuilder;
};

type MeetingNotesJobQueryBuilder<TData = unknown> =
  PromiseLike<{ data: TData | null; error: MeetingNotesJobError | null }> & {
	    eq: (column: string, value: unknown) => MeetingNotesJobQueryBuilder<TData>;
	    neq: (column: string, value: unknown) => MeetingNotesJobQueryBuilder<TData>;
	    is: (column: string, value: unknown) => MeetingNotesJobQueryBuilder<TData>;
    select: (columns: string) => MeetingNotesJobQueryBuilder<TData>;
    maybeSingle: () => Promise<{
      data: TData | null;
      error: MeetingNotesJobError | null;
    }>;
  };

type MeetingNotesJobError = {
  message: string;
};
