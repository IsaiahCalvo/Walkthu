import "server-only";

import type { AccountPlan } from "@/lib/account-plan";
import type {
  RangedUploadedObjectValidationResult,
} from "@/lib/uploaded-object-validation";

export const MAX_WALKTHROUGH_AUDIO_BYTES = 100 * 1024 * 1024;
const POSTGRES_INTEGER_MAX = 2_147_483_647;

export const ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES = new Set([
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/wav",
  "audio/webm",
]);

export type MobileAudioFinalizationInput = {
  userId: string;
  walkthroughId: string;
  recordingId: string;
  clientId: string;
  version: number;
  storagePath: string;
  contentType: string;
  fileSizeBytes: number;
  durationMs: number;
  startedAt: string;
  endedAt: string;
  plan: AccountPlan;
};

export type ParsedAudioFinalizationBody = Omit<
  MobileAudioFinalizationInput,
  "userId" | "walkthroughId" | "recordingId" | "plan"
>;

export type AudioFinalizationResult =
  | {
      ok: true;
      idempotent: boolean;
      storagePath: string;
      sizeBytes: number;
      mimeType: string;
    }
  | {
      ok: false;
      code:
        | "forbidden"
        | "invalid_object"
        | "invalid_request"
        | "persistence_failed"
        | "quota_exceeded"
        | "recording_conflict"
        | "storage_unavailable"
        | "wrong_storage_path";
      reason: string;
      status: number;
    };

type WalkthroughIdentity = {
  id: string;
  ownerId: string;
  organizationId: string | null;
};

type RecordingIdentity = {
  id: string;
  ownerId: string;
  organizationId: string | null;
  walkthroughId: string;
  storagePath: string | null;
  clientId: string;
  version: number;
  durationMs: number | null;
  startedAt: string;
  endedAt: string | null;
};

type PersistAudioResult =
  | "attached"
  | "idempotent"
  | "conflict";

export type AudioFinalizationBoundary = {
  getWalkthrough: (id: string) => Promise<WalkthroughIdentity | null>;
  isActiveOrganizationMember: (
    organizationId: string,
    userId: string,
  ) => Promise<boolean>;
  getRecording: (id: string) => Promise<RecordingIdentity | null>;
  validateObject: (input: {
    storagePath: string;
    expectedSizeBytes: number;
    plan: AccountPlan;
  }) => Promise<RangedUploadedObjectValidationResult>;
  persistRecording: (input: {
    userId: string;
    organizationId: string | null;
    walkthroughId: string;
    recordingId: string;
    clientId: string;
    version: number;
    storagePath: string;
    durationMs: number;
    startedAt: string;
    endedAt: string;
  }) => Promise<PersistAudioResult>;
  promoteObject: (uploadPath: string, storagePath: string) => Promise<void>;
  removeObject: (storagePath: string) => Promise<void>;
};

export function parseAudioFinalizationBody(
  value: unknown,
  recordingId: string,
):
  | { ok: true; value: ParsedAudioFinalizationBody }
  | {
      ok: false;
      result: Extract<AudioFinalizationResult, { ok: false }>;
    } {
  if (!isRecord(value)) return invalidRequest();

  const clientId = stringValue(value.clientId);
  const storagePath = stringValue(value.storagePath);
  const contentType = normalizedMimeType(value.contentType);
  const startedAt = isoTimestamp(value.startedAt);
  const endedAt = isoTimestamp(value.endedAt);
  const version = positiveInteger(value.version);
  const fileSizeBytes = positiveInteger(value.fileSizeBytes);
  const durationMs = nonNegativeInteger(value.durationMs);

  if (
    !clientId ||
    clientId !== recordingId ||
    !storagePath ||
    storagePath.length > 1024 ||
    !contentType ||
    !ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES.has(contentType) ||
    !startedAt ||
    !endedAt ||
    version !== 1 ||
    !fileSizeBytes ||
    fileSizeBytes > MAX_WALKTHROUGH_AUDIO_BYTES ||
    durationMs === null ||
    durationMs > POSTGRES_INTEGER_MAX ||
    Date.parse(endedAt) < Date.parse(startedAt)
  ) {
    return invalidRequest();
  }

  return {
    ok: true,
    value: {
      clientId,
      version,
      storagePath,
      contentType,
      fileSizeBytes,
      durationMs,
      startedAt,
      endedAt,
    },
  };
}

export function canonicalAudioStoragePath(input: {
  userId: string;
  walkthroughId: string;
  recordingId: string;
  contentType: string;
}) {
  const extension = audioExtension(input.contentType);
  return `${input.userId}/walkthroughs/${input.walkthroughId}/recordings/${input.recordingId}.${extension}`;
}

export function audioUploadStoragePath(input: {
  userId: string;
  walkthroughId: string;
  recordingId: string;
  contentType: string;
}) {
  const extension = audioExtension(input.contentType);
  return `${input.userId}/walkthroughs/${input.walkthroughId}/recording-uploads/${input.recordingId}.${extension}`;
}

export async function finalizeMobileAudioUpload(
  input: MobileAudioFinalizationInput,
  boundary: AudioFinalizationBoundary,
): Promise<AudioFinalizationResult> {
  const uploadPath = audioUploadStoragePath(input);
  const canonicalPath = canonicalAudioStoragePath(input);
  if (input.storagePath !== uploadPath) {
    return failure(
      "wrong_storage_path",
      "Audio storage path is invalid.",
      409,
    );
  }

  try {
    const walkthrough = await boundary.getWalkthrough(input.walkthroughId);
    if (!walkthrough) return forbidden();

    const canWrite =
      walkthrough.ownerId === input.userId ||
      (walkthrough.organizationId !== null &&
        (await boundary.isActiveOrganizationMember(
          walkthrough.organizationId,
          input.userId,
        )));
    if (!canWrite) return forbidden();

    let canonicalReady = false;
    const existing = await boundary.getRecording(input.recordingId);
    if (existing) {
      if (
        existing.ownerId !== input.userId ||
        existing.walkthroughId !== walkthrough.id ||
        (existing.organizationId !== null &&
          existing.organizationId !== walkthrough.organizationId)
      ) {
        return recordingConflict();
      }
      if (!recordingMetadataMatches(existing, input)) {
        return recordingConflict();
      }
      if (existing.storagePath === canonicalPath) {
        canonicalReady = true;
      }
      if (existing.storagePath && !canonicalReady) {
        await removeRejectedUpload(boundary, uploadPath);
        return recordingConflict();
      }
    }

    let validation = await boundary.validateObject({
      storagePath: canonicalReady ? canonicalPath : uploadPath,
      expectedSizeBytes: input.fileSizeBytes,
      plan: input.plan,
    });
    if (
      !canonicalReady &&
      !validation.ok &&
      validation.code === "object_missing"
    ) {
      validation = await boundary.validateObject({
        storagePath: canonicalPath,
        expectedSizeBytes: input.fileSizeBytes,
        plan: input.plan,
      });
      canonicalReady = validation.ok;
    }
    if (!validation.ok) {
      if (!canonicalReady && validation.quarantine) {
        await removeRejectedUpload(boundary, uploadPath);
      }
      if (validation.code === "quota_exceeded") {
        return failure("quota_exceeded", validation.reason, 422);
      }
      if (
        validation.code === "object_missing" ||
        validation.code === "storage_unavailable"
      ) {
        return failure("storage_unavailable", validation.reason, 503);
      }
      return failure("invalid_object", validation.reason, 422);
    }
    if (validation.mimeType !== input.contentType) {
      if (!canonicalReady) await removeRejectedUpload(boundary, uploadPath);
      return failure(
        "invalid_object",
        "Uploaded audio type does not match the finalization request.",
        422,
      );
    }

    if (!canonicalReady) {
      try {
        await boundary.promoteObject(uploadPath, canonicalPath);
      } catch {
        const promoted = await boundary.validateObject({
          storagePath: canonicalPath,
          expectedSizeBytes: input.fileSizeBytes,
          plan: input.plan,
        });
        if (!promoted.ok || promoted.mimeType !== input.contentType) {
          return failure(
            "storage_unavailable",
            "Uploaded audio could not be promoted.",
            503,
          );
        }
        validation = promoted;
      }
    }

    const persisted = await boundary.persistRecording({
      userId: input.userId,
      organizationId: walkthrough.organizationId,
      walkthroughId: walkthrough.id,
      recordingId: input.recordingId,
      clientId: input.clientId,
      version: input.version,
      storagePath: canonicalPath,
      durationMs: input.durationMs,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
    });
    if (persisted === "conflict") {
      const winner = await boundary.getRecording(input.recordingId);
      if (winner?.storagePath && winner.storagePath !== canonicalPath) {
        try {
          await boundary.removeObject(canonicalPath);
        } catch {
          // The winning immutable master remains attached; cleanup can retry later.
        }
      }
      return recordingConflict();
    }

    return {
      ok: true,
      idempotent: persisted === "idempotent",
      storagePath: canonicalPath,
      sizeBytes: validation.sizeBytes,
      mimeType: validation.mimeType,
    };
  } catch {
    return failure(
      "persistence_failed",
      "Audio upload could not be finalized.",
      503,
    );
  }
}

async function removeRejectedUpload(
  boundary: AudioFinalizationBoundary,
  uploadPath: string,
) {
  try {
    await boundary.removeObject(uploadPath);
  } catch {
    // Cleanup is best-effort; validation failure remains the source of truth.
  }
}

function audioExtension(mimeType: string) {
  if (mimeType === "audio/aac") return "aac";
  if (mimeType === "audio/mpeg") return "mp3";
  if (mimeType === "audio/wav") return "wav";
  if (mimeType === "audio/webm") return "webm";
  return "m4a";
}

function recordingMetadataMatches(
  recording: RecordingIdentity,
  input: MobileAudioFinalizationInput,
) {
  return recording.clientId === input.clientId &&
    recording.version === input.version &&
    recording.durationMs === input.durationMs &&
    sameTimestamp(recording.startedAt, input.startedAt) &&
    sameTimestamp(recording.endedAt, input.endedAt);
}

function sameTimestamp(left: string | null, right: string | null) {
  return left !== null &&
    right !== null &&
    Date.parse(left) === Date.parse(right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizedMimeType(value: unknown) {
  if (typeof value !== "string") return null;
  return value.split(";")[0]?.trim().toLowerCase() || null;
}

function isoTimestamp(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    Number.isNaN(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    return null;
  }
  return value;
}

function positiveInteger(value: unknown) {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
    ? value
    : null;
}

function nonNegativeInteger(value: unknown) {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
    ? value
    : null;
}

function invalidRequest() {
  return {
    ok: false as const,
    result: failure(
      "invalid_request",
      "Audio finalization request is invalid.",
      400,
    ),
  };
}

function forbidden(): AudioFinalizationResult {
  return failure(
    "forbidden",
    "Audio finalization is not allowed for this walkthrough.",
    403,
  );
}

function recordingConflict(): AudioFinalizationResult {
  return failure(
    "recording_conflict",
    "Audio recording identity conflicts with an existing recording.",
    409,
  );
}

function failure(
  code: Extract<AudioFinalizationResult, { ok: false }>["code"],
  reason: string,
  status: number,
): Extract<AudioFinalizationResult, { ok: false }> {
  return { ok: false, code, reason, status };
}
