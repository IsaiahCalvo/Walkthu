import "server-only";

import { createHash } from "node:crypto";
import {
  anchorToStableKey,
  isAnchorRef,
  type AnchorRef,
} from "@walkthrough/shared";
import {
  enqueueAiJob,
  type AiJobRecord,
} from "@/lib/ai-job-repository";

export type TtsVoiceSettings = Record<string, unknown>;

export type TtsSourceIdentity = {
  table: string;
  id: string;
  revision?: string | number | null;
  hash?: string | null;
  updatedAt?: string | Date | null;
};

export type TtsProviderIdentity = {
  name: string;
  model: string;
  profile?: string | null;
};

export type BuildTtsJobIdentityInput = {
  ownerId: string;
  organizationId?: string | null;
  walkthroughId: string;
  anchor: unknown;
  sourceText: string;
  source: TtsSourceIdentity;
  provider: TtsProviderIdentity;
  voiceId: string;
  voiceSettings?: TtsVoiceSettings | null;
  generationNonce?: string | null;
};

export type TtsJobIdentity = {
  idempotencyKey: string;
  anchor: AnchorRef;
  anchorType: AnchorRef["kind"];
  anchorStableKey: string;
  anchorHash: string;
  sourceText: string;
  sourceTextHash: string;
  voiceId: string;
  voiceSettings: TtsVoiceSettings;
};

export type BuildTtsJobIdentityResult =
  | { ok: true; identity: TtsJobIdentity }
  | { ok: false; reason: string };

export type EnqueueTtsJobInput = BuildTtsJobIdentityInput & {
  supabase: TtsJobSupabase;
  maxAttempts?: number | null;
  outputMimeType?: string | null;
};

export type EnqueueTtsJobResult =
  | {
      ok: true;
      job: AiJobRecord;
      reused: boolean;
      identity: TtsJobIdentity;
    }
  | { ok: false; reason: string };

export type TtsAssetFreshness = "current" | "stale" | "superseded" | "deleted";

export type TtsAssetRecord = {
  id: string;
  ownerId: string;
  organizationId: string | null;
  walkthroughId: string;
  generationJobId: string | null;
  anchorType: string;
  anchor: unknown;
  anchorHash: string;
  anchorTextHash: string;
  source: {
    table: string;
    id: string;
    revision: string | null;
    hash: string | null;
    updatedAt: string | null;
  };
  provider: {
    name: string | null;
    model: string | null;
    profile: string | null;
  };
  voiceId: string;
  voiceSettings: TtsVoiceSettings;
  storagePath: string | null;
  durationMs: number | null;
  mimeType: string | null;
  isCurrent: boolean;
  staleAt: string | null;
  supersededAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  freshness: TtsAssetFreshness;
};

export function buildTtsJobIdentity(
  input: BuildTtsJobIdentityInput,
): BuildTtsJobIdentityResult {
  if (!isAnchorRef(input.anchor)) {
    return { ok: false, reason: "TTS anchor is invalid." };
  }
  if (input.anchor.walkthroughId !== input.walkthroughId) {
    return { ok: false, reason: "TTS anchor does not belong to this walkthrough." };
  }

  const sourceText = input.sourceText.trim();
  if (!sourceText) return { ok: false, reason: "TTS source text is blank." };

  const voiceId = input.voiceId.trim();
  if (!voiceId) return { ok: false, reason: "TTS voice is required." };

  const providerName = input.provider.name.trim();
  const providerModel = input.provider.model.trim();
  if (!providerName || !providerModel) {
    return { ok: false, reason: "TTS provider and model are required." };
  }

  if (!input.source.table.trim() || !input.source.id.trim()) {
    return { ok: false, reason: "TTS source identity is incomplete." };
  }

  const anchorStableKey = anchorToStableKey(input.anchor);
  const anchorHash = sha256(anchorStableKey);
  const sourceTextHash = sha256(sourceText);
  const voiceSettings = normalizeVoiceSettings(input.voiceSettings);
  const idempotencyKey = `ai:tts:${sha256(
    stableStringify({
      anchorHash,
      generationNonce: input.generationNonce ?? null,
      organizationId: input.organizationId ?? null,
      ownerId: input.ownerId,
      provider: {
        model: providerModel,
        name: providerName,
        profile: input.provider.profile ?? null,
      },
      source: {
        hash: input.source.hash ?? null,
        id: input.source.id,
        revision: normalizeComparable(input.source.revision),
        table: input.source.table,
        textHash: sourceTextHash,
        updatedAt: normalizeComparable(input.source.updatedAt),
      },
      voice: {
        id: voiceId,
        settings: voiceSettings,
      },
      walkthroughId: input.walkthroughId,
    }),
  )}`;

  return {
    ok: true,
    identity: {
      idempotencyKey,
      anchor: input.anchor,
      anchorType: input.anchor.kind,
      anchorStableKey,
      anchorHash,
      sourceText,
      sourceTextHash,
      voiceId,
      voiceSettings,
    },
  };
}

export async function enqueueTtsJob(
  input: EnqueueTtsJobInput,
): Promise<EnqueueTtsJobResult> {
  const identity = buildTtsJobIdentity(input);
  if (!identity.ok) return identity;

  const enqueue = await enqueueAiJob({
    supabase: input.supabase,
    ownerId: input.ownerId,
    organizationId: input.organizationId ?? null,
    walkthroughId: input.walkthroughId,
    surface: "tts",
    idempotencyKey: identity.identity.idempotencyKey,
    source: {
      table: input.source.table,
      id: input.source.id,
      hash: identity.identity.sourceTextHash,
      revision: input.source.revision,
      updatedAt: input.source.updatedAt,
    },
    provider: {
      name: input.provider.name,
      model: input.provider.model,
      profile: input.provider.profile ?? null,
    },
    target: {
      table: "tts_assets",
      kind: "tts_audio",
    },
    maxAttempts: input.maxAttempts ?? 3,
    metadata: {
      anchorHash: identity.identity.anchorHash,
      anchorStableKey: identity.identity.anchorStableKey,
      anchorTextHash: identity.identity.sourceTextHash,
      anchorType: identity.identity.anchorType,
      anchorJson: identity.identity.anchor,
      sourceHash: input.source.hash ?? null,
      sourceRevision: normalizeComparable(input.source.revision),
      outputMimeType: input.outputMimeType ?? null,
      voiceId: identity.identity.voiceId,
      voiceSettings: identity.identity.voiceSettings,
    },
  });
  if (!enqueue.ok) return enqueue;

  return {
    ok: true,
    job: enqueue.job,
    reused: enqueue.reused,
    identity: identity.identity,
  };
}

export function buildTtsAssetStoragePath(input: {
  ownerId: string;
  walkthroughId: string;
  jobId: string;
  assetId: string;
  extension: string;
}): string {
  const extension = input.extension.replace(/^\./, "").trim() || "mp3";
  return `${input.ownerId}/walkthroughs/${input.walkthroughId}/tts/${input.jobId}/${input.assetId}.${extension}`;
}

export function mapTtsAssetRow(row: TtsAssetRow): TtsAssetRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    organizationId: row.organization_id,
    walkthroughId: row.walkthrough_id,
    generationJobId: row.generation_job_id,
    anchorType: row.anchor_type,
    anchor: row.anchor_json,
    anchorHash: row.anchor_hash,
    anchorTextHash: row.anchor_text_hash,
    source: {
      table: row.source_table,
      id: row.source_id,
      revision: row.source_revision,
      hash: row.source_hash,
      updatedAt: row.source_updated_at,
    },
    provider: {
      name: row.provider_name,
      model: row.provider_model,
      profile: row.provider_profile,
    },
    voiceId: row.voice_id,
    voiceSettings: normalizeVoiceSettings(row.voice_settings),
    storagePath: row.storage_path,
    durationMs: row.duration_ms,
    mimeType: row.mime_type,
    isCurrent: row.is_current,
    staleAt: row.stale_at,
    supersededAt: row.superseded_at,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    freshness: getTtsAssetFreshness(row),
  };
}

export function getTtsAssetFreshness(
  row: Pick<TtsAssetRow, "deleted_at" | "superseded_at" | "stale_at" | "is_current">,
): TtsAssetFreshness {
  if (row.deleted_at) return "deleted";
  if (row.superseded_at) return "superseded";
  if (row.stale_at || !row.is_current) return "stale";
  return "current";
}

function normalizeVoiceSettings(value: unknown): TtsVoiceSettings {
  return isRecord(value) ? value : {};
}

function normalizeComparable(
  value: string | number | Date | null | undefined,
): string | null {
  if (value === null || value === undefined || value === "") return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;

  return `{${Object.entries(value)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([entryKey, entryValue]) => `${JSON.stringify(entryKey)}:${stableStringify(entryValue)}`)
    .join(",")}}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export type TtsJobSupabase = {
  from: (table: string) => {
    select: (columns: string) => unknown;
    insert: (row: Record<string, unknown>) => unknown;
    update: (row: Record<string, unknown>) => unknown;
  };
};

export type TtsAssetRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  generation_job_id: string | null;
  anchor_type: string;
  anchor_json: unknown;
  anchor_hash: string;
  anchor_text_hash: string;
  source_table: string;
  source_id: string;
  source_revision: string | null;
  source_hash: string | null;
  source_updated_at: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_profile: string | null;
  voice_id: string;
  voice_settings: unknown;
  storage_path: string | null;
  duration_ms: number | null;
  mime_type: string | null;
  is_current: boolean;
  stale_at: string | null;
  superseded_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
