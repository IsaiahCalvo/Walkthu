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
import { loadWalkNodeLabels } from "@/lib/transcription-word-hints";
import { recordBillingUsageEvent } from "@/lib/billing-usage-events";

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
    walkNodes?: string[];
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
    const { titles, categories } = await loadWalkNodeLabels(input.supabase, input.walkthroughId);
    meeting = await generateMeetingIntelligence({
      transcript: input.transcriptText,
      walkNodes: limitSummaryWalkLabels([...titles, ...categories]),
      mode: input.providerProfile,
    });
  } catch (error) {
    return failMeetingNotesJob(input, {
      reason: error instanceof Error ? error.message : "Meeting notes failed.",
      errorCode: "unknown",
    });
  }

  const safeInsight: MeetingIntelligence = {
    ...meeting.insight,
    documentJson: buildMeetingDocumentJson(meeting.insight.sections),
  };

  const insightId = stableUuid(`${input.job.id}:meeting-notes:${input.transcriptId}`);
  const actionItems = safeInsight.actionItems.map((item, index) => ({
    id: stableUuid(`${input.job.id}:action:${index}:${titleForActionItem(item)}`),
    title: titleForActionItem(item),
    status: "open" as const,
    createdAt: now,
  }));

  const publication = await publishMeetingNotesOutputs(input, {
    insightId,
    provider: meeting.provider,
    model: meeting.model,
    insight: safeInsight,
    rawOutput: meeting.rawOutput,
    sourceHash,
    actionItems,
  });
  if (!publication.ok) {
    console.warn("[ai-output-publication] meeting notes rejected", {
      jobId: input.job.id,
      reason: publication.reason,
    });
    return failMeetingNotesJob(input, {
      reason: "Meeting notes could not be published. Try again.",
      errorCode: "unknown",
    });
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
    insight: safeInsight,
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

const MAX_SUMMARY_WALK_LABELS = 100;
const MAX_SUMMARY_WALK_LABEL_LENGTH = 80;
const MAX_SUMMARY_WALK_JSON_LENGTH = 4_000;

function limitSummaryWalkLabels(rawLabels: string[]): string[] {
  const labels = new Set<string>();
  let jsonLength = 2; // Array brackets.

  for (const rawLabel of rawLabels) {
    const label = rawLabel.trim().slice(0, MAX_SUMMARY_WALK_LABEL_LENGTH).trimEnd();
    if (!label || labels.has(label)) continue;

    // Count escaped characters, quotes, and commas as they appear in the prompt.
    jsonLength += JSON.stringify(label).length + (labels.size > 0 ? 1 : 0);
    if (jsonLength > MAX_SUMMARY_WALK_JSON_LENGTH) break;

    labels.add(label);
    if (labels.size === MAX_SUMMARY_WALK_LABELS) break;
  }

  return [...labels];
}

async function defaultGenerateMeetingIntelligence(input: {
  transcript: string;
  walkNodes?: string[];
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

async function publishMeetingNotesOutputs(
  input: ExecuteMeetingNotesJobInput,
  output: {
    insightId: string;
    provider: "offline" | "cloud" | "fallback";
    model: string | null;
    insight: MeetingIntelligence;
    rawOutput: unknown;
    sourceHash: string;
    actionItems: Array<{
      id: string;
      title: string;
      status: "open";
      createdAt: string;
    }>;
  },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const rpc = input.supabase.rpc?.("publish_meeting_notes_job_outputs", {
    p_job_id: input.job.id,
    p_attempt_id: input.attemptId,
    p_actor_id: input.ownerId,
    p_walkthrough_id: input.walkthroughId,
    p_recording_id: input.recordingId,
    p_transcript_id: input.transcriptId,
    p_insight_id: output.insightId,
    p_provider: output.provider,
    p_model: output.model,
    p_summary: output.insight.summary,
    p_talking_points: output.insight.talkingPoints,
    p_sections: output.insight.sections,
    p_next_steps: output.insight.nextSteps,
    p_document_json: output.insight.documentJson,
    p_raw_output: output.rawOutput,
    p_source_hash: output.sourceHash,
    p_source_revision: input.transcriptRevision,
    p_provider_profile: input.providerProfile,
    p_action_items: output.actionItems.map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
    })),
  }) as MeetingNotesJobRpcBuilder | undefined;
  if (!rpc) return { ok: false, reason: "Output publication is unavailable." };

  const { data, error } = await rpc;
  if (error || data !== true) {
    return {
      ok: false,
      reason: error?.message ?? "Output publication was rejected.",
    };
  }
  return { ok: true };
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
    in: (column: string, values: string[]) => MeetingNotesJobQueryBuilder<TData>;
    select: (columns: string) => MeetingNotesJobQueryBuilder<TData>;
    maybeSingle: () => Promise<{
      data: TData | null;
      error: MeetingNotesJobError | null;
    }>;
  };

type MeetingNotesJobError = {
  message: string;
};

type MeetingNotesJobRpcBuilder = PromiseLike<{
  data: boolean | null;
  error: MeetingNotesJobError | null;
}>;
