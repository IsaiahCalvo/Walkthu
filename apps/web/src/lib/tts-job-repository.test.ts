import { describe, expect, it, vi } from "vitest";
import { ANCHOR_VERSION, type TranscriptTextAnchor } from "@walkthrough/shared";
import {
  buildTtsJobIdentity,
  enqueueTtsJob,
  getTtsAssetFreshness,
  mapTtsAssetRow,
  type TtsJobSupabase,
} from "./tts-job-repository";

describe("buildTtsJobIdentity", () => {
  it("rejects blank source text before enqueueing provider work", async () => {
    const supabase = createTtsSupabaseMock();
    const result = await enqueueTtsJob({
      supabase,
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      anchor: transcriptAnchor,
      sourceText: "   ",
      source: { table: "transcripts", id: "transcript-1", revision: 2 },
      provider: { name: "openai", model: "tts-1", profile: "fast" },
      voiceId: "alloy",
    });

    expect(result).toEqual({ ok: false, reason: "TTS source text is blank." });
    expect(supabase.inserts.ai_jobs).toBeUndefined();
  });

  it("builds stable idempotency for the same anchor/source/voice/model identity", () => {
    const input = makeIdentityInput();

    expect(buildTtsJobIdentity(input)).toEqual(buildTtsJobIdentity(input));
  });

  it("uses distinct idempotency keys when voice or model changes", () => {
    const base = buildTtsJobIdentity(makeIdentityInput());
    const differentVoice = buildTtsJobIdentity({
      ...makeIdentityInput(),
      voiceId: "verse",
    });
    const differentModel = buildTtsJobIdentity({
      ...makeIdentityInput(),
      provider: { name: "openai", model: "tts-2", profile: "fast" },
    });

    expect(base.ok && differentVoice.ok && differentModel.ok).toBe(true);
    if (!base.ok || !differentVoice.ok || !differentModel.ok) return;
    expect(differentVoice.identity.idempotencyKey).not.toBe(
      base.identity.idempotencyKey,
    );
    expect(differentModel.identity.idempotencyKey).not.toBe(
      base.identity.idempotencyKey,
    );
  });

  it("enqueues a tts AI job without calling a provider", async () => {
    const supabase = createTtsSupabaseMock();
    const result = await enqueueTtsJob({
      supabase,
      ...makeIdentityInput(),
    });

    expect(result).toMatchObject({
      ok: true,
      reused: false,
      job: { id: "tts-job-1", surface: "tts", status: "queued" },
    });
    expect(supabase.inserts.ai_jobs?.[0]?.[0]).toMatchObject({
      owner_id: "owner-1",
      walkthrough_id: "walk-1",
      surface: "tts",
      source_table: "transcripts",
      source_id: "transcript-1",
      target_table: "tts_assets",
      target_kind: "tts_audio",
      provider_name: "openai",
      provider_model: "tts-1",
      provider_profile: "fast",
      metadata: expect.objectContaining({
        anchorType: "transcript_text",
        voiceId: "alloy",
        outputMimeType: null,
      }),
    });
  });
});

describe("TTS asset mapping", () => {
  it("maps stale and superseded metadata into freshness states", () => {
    expect(getTtsAssetFreshness(makeTtsAssetRow())).toBe("current");
    expect(
      getTtsAssetFreshness(
        makeTtsAssetRow({ stale_at: "2026-05-30T00:00:00Z", is_current: false }),
      ),
    ).toBe("stale");
    expect(
      getTtsAssetFreshness(
        makeTtsAssetRow({ superseded_at: "2026-05-30T00:00:00Z" }),
      ),
    ).toBe("superseded");
    expect(
      getTtsAssetFreshness(makeTtsAssetRow({ deleted_at: "2026-05-30T00:00:00Z" })),
    ).toBe("deleted");

    expect(
      mapTtsAssetRow(
        makeTtsAssetRow({
          stale_at: "2026-05-30T00:00:00Z",
          is_current: false,
        }),
      ),
    ).toMatchObject({
      id: "tts-asset-1",
      anchorType: "transcript_text",
      source: {
        table: "transcripts",
        id: "transcript-1",
        revision: "2",
      },
      provider: {
        name: "openai",
        model: "tts-1",
        profile: "fast",
      },
      voiceId: "alloy",
      freshness: "stale",
    });
  });
});

const transcriptAnchor: TranscriptTextAnchor = {
  kind: "transcript_text",
  version: ANCHOR_VERSION,
  walkthroughId: "walk-1",
  transcriptId: "transcript-1",
  cueIndex: 0,
};

function makeIdentityInput() {
  return {
    ownerId: "owner-1",
    walkthroughId: "walk-1",
    anchor: transcriptAnchor,
    sourceText: "Read this transcript sentence.",
    source: { table: "transcripts", id: "transcript-1", revision: 2 },
    provider: { name: "openai", model: "tts-1", profile: "fast" },
    voiceId: "alloy",
    voiceSettings: { speed: 1 },
  };
}

function createTtsSupabaseMock() {
  const inserts: Record<string, unknown[][]> = {};
  const supabase = {
    inserts,
    from(table: string) {
      return makeQueryBuilder({ table, inserts });
    },
  };

  return supabase as typeof supabase & TtsJobSupabase;
}

function makeQueryBuilder(input: {
  table: string;
  inserts: Record<string, unknown[][]>;
}) {
  let operation: "select" | "insert" = "select";
  const builder = {
    select: vi.fn(() => builder),
    insert: vi.fn((row: unknown) => {
      operation = "insert";
      input.inserts[input.table] ??= [];
      input.inserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    update: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    single: vi.fn(async () => ({
      data: operation === "insert" && input.table === "ai_jobs" ? makeAiJobRow() : null,
      error: null,
    })),
    maybeSingle: vi.fn(async () => ({
      data: null,
      error: null,
    })),
  };
  return builder;
}

function makeAiJobRow() {
  return {
    id: "tts-job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    parent_job_id: null,
    supersedes_job_id: null,
    superseded_by_job_id: null,
    surface: "tts",
    status: "queued",
    idempotency_key: "tts-key-1",
    source_table: "transcripts",
    source_id: "transcript-1",
    source_hash: "source-hash",
    source_revision: "2",
    source_updated_at: null,
    target_table: "tts_assets",
    target_id: null,
    target_kind: "tts_audio",
    provider_name: "openai",
    provider_model: "tts-1",
    provider_profile: "fast",
    provider_request_id: null,
    attempts: 0,
    max_attempts: 3,
    run_after: "2026-05-30T00:00:00Z",
    locked_at: null,
    locked_by: null,
    started_at: null,
    completed_at: null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    metadata: {},
    result: null,
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
  };
}

function makeTtsAssetRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "tts-asset-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    generation_job_id: "tts-job-1",
    anchor_type: "transcript_text",
    anchor_json: transcriptAnchor,
    anchor_hash: "anchor-hash",
    anchor_text_hash: "text-hash",
    source_table: "transcripts",
    source_id: "transcript-1",
    source_revision: "2",
    source_hash: "source-hash",
    source_updated_at: "2026-05-30T00:00:00Z",
    provider_name: "openai",
    provider_model: "tts-1",
    provider_profile: "fast",
    voice_id: "alloy",
    voice_settings: { speed: 1 },
    storage_path: "owner-1/walkthroughs/walk-1/tts/tts-job-1/tts-asset-1.mp3",
    duration_ms: 1200,
    mime_type: "audio/mpeg",
    is_current: true,
    stale_at: null,
    superseded_at: null,
    deleted_at: null,
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
    ...overrides,
  };
}
