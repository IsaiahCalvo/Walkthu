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
      nodeLabels: true,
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
    const generateMeetingIntelligence = vi.fn(async () => ({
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
    }));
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
        generateMeetingIntelligence,
      },
    );

    expect(generateMeetingIntelligence).toHaveBeenCalledWith({
      transcript: "Isaiah should call Lisa about panel access.",
      mode: "cloud",
      walkNodes: ["D-117", "Door"],
    });
    expect(supabase.queries).toContainEqual(expect.objectContaining({
      table: "nodes",
      filters: [
        { method: "eq", column: "walkthrough_id", value: "walk-1" },
        { method: "is", column: "deleted_at", value: null },
      ],
    }));
    expect(result).toMatchObject({
      ok: true,
      actionItemCount: 1,
      insightProvider: "cloud",
      insightModel: "gemini",
      aiJobId: "meeting-job-1",
    });
    expect(supabase.rpc).toHaveBeenCalledWith(
      "publish_meeting_notes_job_outputs",
      expect.objectContaining({
        p_job_id: "meeting-job-1",
        p_attempt_id: "meeting-attempt-1",
        p_actor_id: "owner-1",
        p_walkthrough_id: "walk-1",
        p_recording_id: "recording-1",
        p_transcript_id: "transcript-1",
        p_provider: "cloud",
        p_model: "gemini",
        p_summary: "Panel access needs follow-up.",
        p_source_revision: 3,
        p_provider_profile: "cloud",
        p_action_items: [
          expect.objectContaining({ title: "Isaiah: Call Lisa", status: "open" }),
        ],
      }),
    );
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

  it("publishes shared meeting notes through the canonical transaction", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({ status: "succeeded" }),
      attemptResult: makeAttemptRow({ status: "succeeded" }),
    });

    await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({ ownerId: "member-2", organizationId: "org-1" }),
        attemptId: "meeting-attempt-1",
        ownerId: "member-2",
        walkthroughId: "shared-walkthrough",
        recordingId: "shared-recording",
        transcriptId: "other-member-transcript",
        transcriptText: "Shared transcript.",
        transcriptRevision: 2,
        providerProfile: "cloud",
      },
      {
        now: () => new Date("2026-05-30T00:00:00Z"),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: null,
          insight: {
            summary: "Shared transcript.",
            talkingPoints: [],
            sections: [],
            actionItems: [
              {
                owner: null,
                title: "Follow up",
                due: null,
                evidenceQuote: null,
              },
            ],
            nextSteps: [],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(supabase.rpc).toHaveBeenCalledWith(
      "publish_meeting_notes_job_outputs",
      expect.objectContaining({
        p_actor_id: "member-2",
        p_walkthrough_id: "shared-walkthrough",
        p_transcript_id: "other-member-transcript",
      }),
    );
    expect(supabase.inserts.billing_usage_events?.[0]?.[0]).toMatchObject({
      owner_id: "member-2",
      organization_id: "org-1",
      source_id: "other-member-transcript",
    });
  });

  it("canonicalizes provider documents for persistence and returned insight", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({ status: "succeeded" }),
      attemptResult: makeAttemptRow({ status: "succeeded" }),
    });
    const hugeAttribute = "x".repeat(50_000);

    const result = await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob(),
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
                kind: "summary",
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
                  attrs: { src: "/api/floor-assets/asset-1/file" },
                },
                {
                  type: "drawingCanvas",
                  attrs: {
                    dataUrl: "data:image/svg+xml,<svg onload=alert(1) />",
                    payload: hugeAttribute,
                  },
                },
                {
                  type: "providerExtension",
                  attrs: { executable: true },
                },
              ],
            },
          },
        })),
      },
    );

    const canonicalDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Summary" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Panel access needs follow-up." },
          ],
        },
      ],
    };
    expect(supabase.rpc).toHaveBeenCalledWith(
      "publish_meeting_notes_job_outputs",
      expect.objectContaining({ p_document_json: canonicalDocument }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.insight.documentJson).toEqual(canonicalDocument);
    }
  });

  it("returns a safe error when atomic publication rejects stale access", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      publicationError: "AI output publication authorization failed",
      jobResult: makeJobRow({ status: "failed" }),
      attemptResult: makeAttemptRow({ status: "failed" }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await executeMeetingNotesJob(
      {
        supabase,
        job: makeJob({ status: "running" }),
        attemptId: "meeting-attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptId: "transcript-1",
        transcriptText: "Access changed.",
        transcriptRevision: 1,
        providerProfile: "offline",
      },
      {
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "fallback" as const,
          model: null,
          rawOutput: null,
          insight: {
            summary: "Access changed.",
            talkingPoints: [],
            sections: [],
            actionItems: [],
            nextSteps: [],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(result).toMatchObject({
      ok: false,
      reason: "Meeting notes could not be published. Try again.",
    });
    expect(supabase.inserts.billing_usage_events).toBeUndefined();
    warn.mockRestore();
  });

  it.each([
    {
      limit: "unique label count",
      titles: Array.from({ length: 150 }, (_, index) => `Door ${index}`),
      categories: [],
      expectedCount: 100,
    },
    {
      limit: "serialized prompt size",
      titles: ["   ", "Lobby", " Lobby "],
      categories: Array.from(
        { length: 150 },
        (_, index) => `Category ${index} ${"\u0000".repeat(2_000)}End`,
      ),
      expectedCount: 10,
    },
  ])("caps walk context by $limit", async ({ titles, categories, expectedCount }) => {
    const job = makeJob({ id: "meeting-job-1", surface: "meeting_notes", status: "running" });
    const supabase = createMeetingNotesSupabaseMock({
      nodeLabelRows: {
        nodes: titles.map((title) => ({ title, node_type_id: "category" })),
        node_types: categories.map((name) => ({ name })),
      },
      jobResult: makeJobRow({ id: job.id, surface: "meeting_notes", status: "succeeded" }),
      attemptResult: makeAttemptRow({ jobId: job.id }),
    });
    const generateMeetingIntelligence = vi.fn(async (_input: { walkNodes?: string[] }) => {
      return {
        provider: "offline" as const,
        model: null,
        rawOutput: null,
        insight: {
          summary: "Confirm panel access.",
          talkingPoints: [],
          sections: [],
          actionItems: [],
          nextSteps: [],
          documentJson: { type: "doc" as const, content: [] },
        },
      };
    });

    const result = await executeMeetingNotesJob({
      supabase,
      job,
      attemptId: "meeting-attempt-1",
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      transcriptId: "transcript-1",
      transcriptText: "Confirm panel access.",
      transcriptRevision: 1,
      providerProfile: "offline",
    }, { generateMeetingIntelligence });

    expect(generateMeetingIntelligence).toHaveBeenCalledOnce();
    const labels = generateMeetingIntelligence.mock.calls[0][0].walkNodes ?? [];
    expect(labels).toHaveLength(expectedCount);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((label) => label.length > 0 && label.length <= 80)).toBe(true);
    expect(JSON.stringify(labels).length).toBeLessThanOrEqual(4_000);
    if (categories.length > 0) {
      expect(labels.slice(0, 2)).toEqual(["Lobby", categories[0].slice(0, 80)]);
    }
    expect(result.ok).toBe(true);
  });

  it("marks provider failures on the meeting-note attempt", async () => {
    const supabase = createMeetingNotesSupabaseMock({
      jobResult: makeJobRow({
        id: "meeting-job-1",
        surface: "meeting_notes",
        status: "failed",
        error_code: "unknown",
        error_message: "The job failed. Retry or contact support if it continues.",
      }),
      attemptResult: makeAttemptRow({
        id: "meeting-attempt-1",
        jobId: "meeting-job-1",
        status: "failed",
        error_code: "unknown",
        error_message: "The job failed. Retry or contact support if it continues.",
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
      error_message: "The job failed. Retry or contact support if it continues.",
    });
    expect(supabase.updates.ai_jobs?.[0]).toMatchObject({
      status: "failed",
      error_code: "unknown",
      error_message: "The job failed. Retry or contact support if it continues.",
    });
  });
});

function createMeetingNotesSupabaseMock(input: {
  nodeLabels?: boolean;
  nodeLabelRows?: {
    nodes: Array<{ title: string; node_type_id: string }>;
    node_types: Array<{ name: string }>;
  };
  existingJob?: AiJobRow | null;
  insertedJob?: AiJobRow;
  publicationError?: string;
  jobResult: AiJobRow;
  attemptResult: AiJobAttemptRow;
  claimJob?: AiJobRow;
  claimAttempt?: AiJobAttemptRow;
}) {
  const inserts: Record<string, unknown[][]> = {};
  const upserts: Record<string, unknown[][]> = {};
  const updates: Record<string, Array<Record<string, unknown>>> = {};
  const queries: QueryCall[] = [];
  const supabase = {
    inserts,
    upserts,
    updates,
    queries,
    from(table: string) {
      const rows = input.nodeLabelRows ?? (input.nodeLabels
        ? { nodes: [{ title: "D-117", node_type_id: "door" }], node_types: [{ name: "Door" }] }
        : null);
      return makeQueryBuilder({
        table,
        rows: table === "nodes" ? rows?.nodes : table === "node_types" ? rows?.node_types : undefined,
        inserts,
        upserts,
        updates,
        queries,
        existingJob: input.existingJob ?? null,
        insertedJob: input.insertedJob ?? input.jobResult,
        jobResult: input.jobResult,
        attemptResult: input.attemptResult,
      });
    },
    rpc: vi.fn((functionName: string) => {
      if (functionName.startsWith("publish_")) {
        return Promise.resolve({
          data: input.publicationError ? null : true,
          error: input.publicationError
            ? { message: input.publicationError }
            : null,
        });
      }
      return {
        maybeSingle: vi.fn(async () => ({
          data: {
            job: input.claimJob ?? input.jobResult,
            attempt: input.claimAttempt ?? input.attemptResult,
          },
          error: null,
        })),
      };
    }),
  };

  return supabase as typeof supabase & MeetingNotesJobSupabase;
}

function makeQueryBuilder(input: {
  table: string;
  rows?: unknown[];
  inserts: Record<string, unknown[][]>;
  upserts: Record<string, unknown[][]>;
  updates: Record<string, Array<Record<string, unknown>>>;
  queries: QueryCall[];
  existingJob: AiJobRow | null;
  insertedJob: AiJobRow;
  jobResult: AiJobRow;
  attemptResult: AiJobAttemptRow;
}) {
  let operation: "select" | "insert" | "upsert" | "update" = "select";
  let query: QueryCall | null = null;
  const startQuery = (
    nextOperation: QueryCall["operation"],
    payload?: unknown,
  ) => {
    operation = nextOperation;
    if (!query) {
      query = { table: input.table, operation: nextOperation, payload, filters: [] };
      input.queries.push(query);
    }
  };
  const addFilter = (
    method: QueryFilter["method"],
    column: string,
    value: unknown,
  ) => {
    startQuery(operation);
    query?.filters.push({ method, column, value });
  };
  const builder = {
    select: vi.fn(() => {
      startQuery(operation);
      return builder;
    }),
    insert: vi.fn((row: unknown) => {
      startQuery("insert", row);
      input.inserts[input.table] ??= [];
      input.inserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    upsert: vi.fn((row: unknown) => {
      startQuery("upsert", row);
      input.upserts[input.table] ??= [];
      input.upserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    update: vi.fn((row: Record<string, unknown>) => {
      startQuery("update", row);
      input.updates[input.table] ??= [];
      input.updates[input.table]?.push(row);
      return builder;
    }),
    eq: vi.fn((column: string, value: unknown) => {
      addFilter("eq", column, value);
      return builder;
    }),
    neq: vi.fn((column: string, value: unknown) => {
      addFilter("neq", column, value);
      return builder;
    }),
    in: vi.fn((column: string, value: unknown[]) => {
      addFilter("in", column, value);
      return builder;
    }),
    is: vi.fn((column: string, value: unknown) => {
      addFilter("is", column, value);
      return builder;
    }),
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
    ) => Promise.resolve({ data: input.rows ?? null, error: null }).then(resolve, reject),
  };
  return builder;
}

type QueryFilter = {
  method: "eq" | "neq" | "in" | "is";
  column: string;
  value: unknown;
};

type QueryCall = {
  table: string;
  operation: "select" | "insert" | "upsert" | "update";
  payload?: unknown;
  filters: QueryFilter[];
};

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
