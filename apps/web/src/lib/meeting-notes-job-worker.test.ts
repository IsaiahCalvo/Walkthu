import { describe, expect, it, vi } from "vitest";
import type { AiJobRecord } from "./ai-job-repository";
import {
  buildMeetingNotesSourceHash,
  enqueueAndRunMeetingNotesJob,
  executeMeetingNotesJob,
  type MeetingNotesJobSupabase,
} from "./meeting-notes-job-worker";

describe("buildMeetingNotesSourceHash", () => {
  it("creates a stable source hash from transcript text", () => {
    expect(buildMeetingNotesSourceHash("Confirm panel access.")).toBe(
      buildMeetingNotesSourceHash("Confirm panel access."),
    );
    expect(buildMeetingNotesSourceHash("Confirm panel access.")).not.toBe(
      buildMeetingNotesSourceHash("Confirm roof access."),
    );
  });
});

describe("enqueueAndRunMeetingNotesJob", () => {
  it("reuses an already completed matching job without provider work", async () => {
    const existingJob = makeJobRow({
      id: "existing-meeting-job",
      surface: "meeting_notes",
      status: "succeeded",
    });
    const supabase = createMeetingNotesSupabaseMock({
      existingJob,
      jobResult: existingJob,
      attemptResult: makeAttemptRow({ jobId: "existing-meeting-job" }),
    });
    const generateMeetingIntelligence = vi.fn();

    const result = await enqueueAndRunMeetingNotesJob({
      supabase,
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      transcriptId: "transcript-1",
      transcriptText: "Confirm panel access.",
      transcriptRevision: 3,
      providerProfile: "auto",
      workerId: "worker-1",
      dependencies: { generateMeetingIntelligence },
    });

    expect(result).toMatchObject({
      ok: true,
      reused: true,
      execution: null,
    });
    expect(generateMeetingIntelligence).not.toHaveBeenCalled();
    expect(supabase.inserts.ai_jobs).toBeUndefined();
  });
});

describe("executeMeetingNotesJob", () => {
  it("writes meeting-note outputs and completes the claimed attempt", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({
        id: "meeting-job-1",
        surface: "meeting_notes",
        status: "succeeded",
      }),
      attemptResult: makeAttemptRow({
        id: "meeting-attempt-1",
        jobId: "meeting-job-1",
        status: "succeeded",
      }),
    });
    const result = await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({
          id: "meeting-job-1",
          surface: "meeting_notes",
          status: "running",
        }),
        attemptId: "meeting-attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptId: "transcript-1",
        transcriptText: "Isaiah should call Lisa about panel access.",
        transcriptRevision: 3,
        providerProfile: "cloud",
      },
      {
        now: () => new Date("2026-05-30T00:00:00Z"),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: { safe: true },
          insight: {
            summary: "Panel access needs follow-up.",
            talkingPoints: ["Panel access"],
            sections: [],
            actionItems: [
              {
                owner: "Isaiah",
                title: "Call Lisa",
                due: null,
                evidenceQuote: null,
              },
            ],
            nextSteps: ["Confirm access"],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(result).toMatchObject({
      ok: true,
      actionItemCount: 1,
      insightProvider: "cloud",
      insightModel: "gemini",
      aiJobId: "meeting-job-1",
    });
    expect(supabase.updates.transcript_insights?.[0]).toMatchObject({
      is_current: false,
      superseded_at: "2026-05-30T00:00:00.000Z",
    });
    expect(supabase.updates.action_items?.[0]).toMatchObject({
      deleted_at: "2026-05-30T00:00:00.000Z",
    });
    expect(supabase.upserts.action_items?.[0]?.[0]).toMatchObject({
      owner_id: "owner-1",
      walkthrough_id: "walk-1",
      transcript_id: "transcript-1",
      title: "Isaiah: Call Lisa",
      status: "open",
      deleted_at: null,
    });
    expect(supabase.upserts.transcript_insights?.[0]?.[0]).toMatchObject({
      owner_id: "owner-1",
      walkthrough_id: "walk-1",
      recording_id: "recording-1",
      transcript_id: "transcript-1",
      provider: "cloud",
      model: "gemini",
      summary: "Panel access needs follow-up.",
      generation_job_id: "meeting-job-1",
      source_transcript_id: "transcript-1",
      source_transcript_revision: 3,
      provider_profile: "cloud",
      is_current: true,
      stale_at: null,
      superseded_at: null,
      deleted_at: null,
    });
    expect(supabase.updates.ai_job_attempts?.[0]).toMatchObject({
      status: "succeeded",
    });
    expect(supabase.updates.ai_jobs?.[0]).toMatchObject({
      status: "succeeded",
      result: expect.objectContaining({
        meetingNotesId: expect.any(String),
        actionItemCount: 1,
      }),
    });
  });

  it("strips an external image src from AI documentJson before persisting", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({ id: "meeting-job-1", surface: "meeting_notes" }),
      attemptResult: makeAttemptRow({
        id: "meeting-attempt-1",
        jobId: "meeting-job-1",
      }),
    });

    await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({ id: "meeting-job-1", surface: "meeting_notes", status: "running" }),
        attemptId: "meeting-attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptId: "transcript-1",
        transcriptText: "Panel access.",
        transcriptRevision: 1,
        providerProfile: "cloud",
      },
      {
        now: () => new Date("2026-05-30T00:00:00Z"),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: {},
          insight: {
            summary: "Panel access needs follow-up.",
            talkingPoints: [],
            sections: [
              {
                title: "Summary",
                kind: "summary" as const,
                body: "Panel access needs follow-up.",
                items: [],
              },
            ],
            actionItems: [],
            nextSteps: [],
            documentJson: {
              type: "doc" as const,
              content: [
                {
                  type: "image",
                  attrs: { src: "https://evil.example/x.png" },
                },
              ],
            },
          },
        })),
      },
    );

    const persisted = supabase.upserts.transcript_insights?.[0]?.[0] as {
      document_json: unknown;
    };
    expect(hasExternalImageSrc(persisted.document_json)).toBe(false);
    // The rejected AI doc is replaced by the section-built fallback.
    expect(persisted.document_json).toEqual({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Summary" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Panel access needs follow-up." }],
        },
      ],
    });
  });

  it("passes safe AI documentJson through unchanged", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({ id: "meeting-job-1", surface: "meeting_notes" }),
      attemptResult: makeAttemptRow({
        id: "meeting-attempt-1",
        jobId: "meeting-job-1",
      }),
    });
    const safeDoc = {
      type: "doc" as const,
      content: [
        { type: "image", attrs: { src: "/api/floor-assets/abc/file" } },
      ],
    };

    await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({ id: "meeting-job-1", surface: "meeting_notes", status: "running" }),
        attemptId: "meeting-attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptId: "transcript-1",
        transcriptText: "Panel access.",
        transcriptRevision: 1,
        providerProfile: "cloud",
      },
      {
        now: () => new Date("2026-05-30T00:00:00Z"),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: {},
          insight: {
            summary: "Panel access.",
            talkingPoints: [],
            sections: [
              { title: "Summary", kind: "summary" as const, body: "x", items: [] },
            ],
            actionItems: [],
            nextSteps: [],
            documentJson: safeDoc,
          },
        })),
      },
    );

    const persisted = supabase.upserts.transcript_insights?.[0]?.[0] as {
      document_json: unknown;
    };
    expect(persisted.document_json).toEqual(safeDoc);
  });

  it("marks provider failures on the meeting-note attempt", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({
        id: "meeting-job-1",
        surface: "meeting_notes",
        status: "failed",
        error_code: "unknown",
        error_message: "Provider failed",
      }),
      attemptResult: makeAttemptRow({
        id: "meeting-attempt-1",
        jobId: "meeting-job-1",
        status: "failed",
        error_code: "unknown",
        error_message: "Provider failed",
      }),
    });

    const result = await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({
          id: "meeting-job-1",
          surface: "meeting_notes",
          status: "running",
          attempts: 3,
          maxAttempts: 3,
        }),
        attemptId: "meeting-attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptId: "transcript-1",
        transcriptText: "Confirm panel access.",
        transcriptRevision: 1,
        providerProfile: "cloud",
      },
      {
        generateMeetingIntelligence: vi.fn(async () => {
          throw new Error("Provider failed");
        }),
      },
    );

    expect(result).toMatchObject({ ok: false, reason: "Provider failed" });
    expect(supabase.upserts.transcript_insights).toBeUndefined();
    expect(supabase.updates.ai_job_attempts?.[0]).toMatchObject({
      status: "failed",
      error_code: "unknown",
      error_message: "Provider failed",
    });
    expect(supabase.updates.ai_jobs?.[0]).toMatchObject({
      status: "failed",
      error_code: "unknown",
      error_message: "Provider failed",
    });
  });
});

function hasExternalImageSrc(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(hasExternalImageSrc);
  const node = value as Record<string, unknown>;
  if (node.type === "image") {
    const attrs = node.attrs as Record<string, unknown> | undefined;
    const src = attrs?.src;
    if (typeof src === "string" && /^https?:/i.test(src)) return true;
  }
  return hasExternalImageSrc(node.content);
}

function createMeetingNotesSupabaseMock(input: {
  existingJob?: AiJobRow | null;
  insertedJob?: AiJobRow;
  jobResult: AiJobRow;
  attemptResult: AiJobAttemptRow;
  claimJob?: AiJobRow;
  claimAttempt?: AiJobAttemptRow;
}) {
  const inserts: Record<string, unknown[][]> = {};
  const upserts: Record<string, unknown[][]> = {};
  const updates: Record<string, Array<Record<string, unknown>>> = {};
  const supabase = {
    inserts,
    upserts,
    updates,
    from(table: string) {
      return makeQueryBuilder({
        table,
        inserts,
        upserts,
        updates,
        existingJob: input.existingJob ?? null,
        insertedJob: input.insertedJob ?? input.jobResult,
        jobResult: input.jobResult,
        attemptResult: input.attemptResult,
      });
    },
    rpc: vi.fn(() => ({
      maybeSingle: vi.fn(async () => ({
        data: {
          job: input.claimJob ?? input.jobResult,
          attempt: input.claimAttempt ?? input.attemptResult,
        },
        error: null,
      })),
    })),
  };

  return supabase as typeof supabase & MeetingNotesJobSupabase;
}

function makeQueryBuilder(input: {
  table: string;
  inserts: Record<string, unknown[][]>;
  upserts: Record<string, unknown[][]>;
  updates: Record<string, Array<Record<string, unknown>>>;
  existingJob: AiJobRow | null;
  insertedJob: AiJobRow;
  jobResult: AiJobRow;
  attemptResult: AiJobAttemptRow;
}) {
  let operation: "select" | "insert" | "upsert" | "update" = "select";
  const builder = {
    select: vi.fn(() => builder),
    insert: vi.fn((row: unknown) => {
      operation = "insert";
      input.inserts[input.table] ??= [];
      input.inserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    upsert: vi.fn((row: unknown) => {
      operation = "upsert";
      input.upserts[input.table] ??= [];
      input.upserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    update: vi.fn((row: Record<string, unknown>) => {
      operation = "update";
      input.updates[input.table] ??= [];
      input.updates[input.table]?.push(row);
      return builder;
    }),
    eq: vi.fn(() => builder),
    neq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    is: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    single: vi.fn(async () => ({
      data: operation === "insert" && input.table === "ai_jobs" ? input.insertedJob : null,
      error: null,
    })),
    maybeSingle: vi.fn(async () => ({
      data:
        input.table === "ai_jobs"
          ? operation === "select"
            ? input.existingJob
            : input.jobResult
          : input.table === "ai_job_attempts"
            ? input.attemptResult
            : null,
      error: null,
    })),
    then: (
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
  };
  return builder;
}

function makeJob(overrides: Partial<AiJobRecord> = {}): AiJobRecord {
  return {
    id: "meeting-job-1",
    ownerId: "owner-1",
    organizationId: null,
    walkthroughId: "walk-1",
    parentJobId: null,
    supersedesJobId: null,
    supersededByJobId: null,
    surface: "meeting_notes",
    status: "running",
    idempotencyKey: "meeting-key-1",
    source: {
      table: "transcripts",
      id: "transcript-1",
      hash: null,
      revision: "1",
      updatedAt: null,
    },
    target: {
      table: "transcript_insights",
      id: null,
      kind: "meeting_notes",
    },
    provider: {
      name: null,
      model: null,
      profile: "auto",
      requestId: null,
    },
    attempts: 1,
    maxAttempts: 3,
    runAfter: "2026-05-30T00:00:00Z",
    lockedAt: "2026-05-30T00:00:00Z",
    lockedBy: "worker-1",
    startedAt: "2026-05-30T00:00:00Z",
    completedAt: null,
    canceledAt: null,
    errorCode: null,
    errorMessage: null,
    metadata: {},
    result: null,
    createdAt: "2026-05-30T00:00:00Z",
    updatedAt: "2026-05-30T00:00:00Z",
    ...overrides,
  };
}

function makeJobRow(overrides: Partial<AiJobRow> = {}): AiJobRow {
  return {
    id: "meeting-job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    parent_job_id: null,
    supersedes_job_id: null,
    superseded_by_job_id: null,
    surface: "meeting_notes",
    status: "running",
    idempotency_key: "meeting-key-1",
    source_table: "transcripts",
    source_id: "transcript-1",
    source_hash: null,
    source_revision: "1",
    source_updated_at: null,
    target_table: "transcript_insights",
    target_id: null,
    target_kind: "meeting_notes",
    provider_name: null,
    provider_model: null,
    provider_profile: "auto",
    provider_request_id: null,
    attempts: 1,
    max_attempts: 3,
    run_after: "2026-05-30T00:00:00Z",
    locked_at: null,
    locked_by: null,
    started_at: "2026-05-30T00:00:00Z",
    completed_at:
      overrides.status === "succeeded" || overrides.status === "failed"
        ? "2026-05-30T00:00:01Z"
        : null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    metadata: {},
    result: null,
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
    ...overrides,
  };
}

function makeAttemptRow(
  overrides: Partial<AiJobAttemptRow> & { jobId?: string } = {},
): AiJobAttemptRow {
  return {
    id: "meeting-attempt-1",
    job_id: overrides.jobId ?? "meeting-job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    surface: "meeting_notes",
    attempt_number: 1,
    worker_id: "worker-1",
    provider_name: null,
    provider_model: null,
    provider_request_id: null,
    status: overrides.status ?? "running",
    error_code: null,
    error_message: null,
    started_at: "2026-05-30T00:00:00Z",
    completed_at:
      overrides.status === "succeeded" || overrides.status === "failed"
        ? "2026-05-30T00:00:01Z"
        : null,
    metadata: {},
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
    ...overrides,
  };
}

type AiJobRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  parent_job_id: string | null;
  supersedes_job_id: string | null;
  superseded_by_job_id: string | null;
  surface: "transcription" | "meeting_notes" | "tts";
  status:
    | "queued"
    | "running"
    | "retrying"
    | "succeeded"
    | "failed"
    | "canceled"
    | "superseded";
  idempotency_key: string;
  source_table: string;
  source_id: string;
  source_hash: string | null;
  source_revision: string | null;
  source_updated_at: string | null;
  target_table: string | null;
  target_id: string | null;
  target_kind: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_profile: string | null;
  provider_request_id: string | null;
  attempts: number;
  max_attempts: number;
  run_after: string;
  locked_at: string | null;
  locked_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  canceled_at: string | null;
  error_code: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
  result: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

type AiJobAttemptRow = {
  id: string;
  job_id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  surface: "transcription" | "meeting_notes" | "tts";
  attempt_number: number;
  worker_id: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_request_id: string | null;
  status: "running" | "succeeded" | "failed";
  error_code: string | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};
