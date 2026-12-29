import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import "server-only";

import { storageGbFor, type AccountPlan, type BillingPlanId } from "@/lib/account-plan";
import type {
  RangedUploadedObjectValidationResult,
} from "@/lib/uploaded-object-validation";

export const MAX_WALKTHROUGH_AUDIO_BYTES = MAX_UPLOAD_BYTES;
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
  personalPlan: AccountPlan;
  personalBillingPlanId?: BillingPlanId;
};

export type ParsedAudioFinalizationBody = Omit<
  MobileAudioFinalizationInput,
  "userId" | "walkthroughId" | "recordingId" | "personalPlan" | "personalBillingPlanId"
>;

export type AudioFinalizationResult =
  | {
      ok: true;
      idempotent: boolean;
      storagePath: string;
      sizeBytes: number;
      mimeType: string;
      authorizationMode: "legacy" | "reserved";
    }
  | {
      ok: false;
      code:
        | "forbidden"
        | "authorization_required"
        | "invalid_object"
        | "invalid_request"
        | "persistence_failed"
        | "quota_exceeded"
        | "rate_limited"
        | "recording_conflict"
        | "storage_unavailable"
        | "wrong_storage_path";
      reason: string;
      status: number;
      diagnostic: AudioFinalizationDiagnostic;
    };

export type AudioFinalizationStage =
  | "access"
  | "authorization"
  | "cleanup"
  | "lookup"
  | "persist"
  | "promote"
  | "validate";

export type AudioFinalizationDiagnostic = {
  stage: AudioFinalizationStage;
  cause:
    | "access_denied"
    | "conflict"
    | "database_unavailable"
    | "invalid_request"
    | "object_rejected"
    | "reservation_busy"
    | "reservation_missing"
    | "storage_unavailable"
    | "unexpected";
};

type WalkthroughIdentity = {
  id: string;
  ownerId: string;
  organizationId: string | null;
  organizationBillingStatus: string | null;
};

export type AudioUploadReservationIdentity = {
  recordingId: string;
  ownerId: string;
  organizationId: string | null;
  walkthroughId: string;
  storagePath: string;
  contentType: string;
  expectedSizeBytes: number;
  plan: AccountPlan;
  status: "finalizing";
  expiresAt: string;
  claimId: string;
};

export type AudioUploadReservationClaim =
  | {
      outcome: "claimed";
      reservation: AudioUploadReservationIdentity;
    }
  | { outcome: "busy" | "legacy_allowed" | "missing" };

export type LegacyAudioQuotaReservationResult =
  | { ok: true }
  | {
      ok: false;
      code: "cleanup_pending" | "conflict" | "quota_exceeded" | "rate_limited";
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
  deletedAt: string | null;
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
  claimReservation: (
    recordingId: string,
    ownerId: string,
  ) => Promise<AudioUploadReservationClaim>;
  reserveLegacyQuota: (input: {
    recordingId: string;
    ownerId: string;
    organizationId: string | null;
    walkthroughId: string;
    storagePath: string;
    contentType: string;
    expectedSizeBytes: number;
    plan: AccountPlan;
    quotaLimitBytes: number | null;
  }) => Promise<LegacyAudioQuotaReservationResult>;
  validateObject: (input: {
    storagePath: string;
    expectedSizeBytes: number;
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
  releaseReservation: (
    recordingId: string,
    ownerId: string,
    status: "reserved" | "finalized" | "rejected",
    claimId: string,
  ) => Promise<void>;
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

export function effectiveAudioUploadPlan(input: {
  personalPlan: AccountPlan;
  organizationId: string | null;
  organizationBillingStatus: string | null;
}): AccountPlan {
  if (!input.organizationId) return input.personalPlan;
  return input.organizationBillingStatus === "active" ? "enterprise" : "free";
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
      { stage: "authorization", cause: "invalid_request" },
    );
  }

  let stage: AudioFinalizationStage = "access";
  let activeReservation: AudioUploadReservationIdentity | null = null;
  let authorizationMode: "legacy" | "reserved" = "reserved";
  try {
    const walkthrough = await boundary.getWalkthrough(input.walkthroughId);
    if (!walkthrough) return forbidden();

    const canWrite = walkthrough.organizationId === null
      ? walkthrough.ownerId === input.userId
      : await boundary.isActiveOrganizationMember(
          walkthrough.organizationId,
          input.userId,
        );
    if (!canWrite) return forbidden();

    const effectivePlan = effectiveAudioUploadPlan({
      personalPlan: input.personalPlan,
      organizationId: walkthrough.organizationId,
      organizationBillingStatus: walkthrough.organizationBillingStatus,
    });

    stage = "lookup";
    let canonicalReady = false;
    const existing = await boundary.getRecording(input.recordingId);
    if (existing) {
      if (
        Boolean(existing.deletedAt) ||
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
        return recordingConflict();
      }
    }

    stage = "authorization";
    let legacyAllowed = false;
    const initialClaim = await boundary.claimReservation(
      input.recordingId,
      input.userId,
    );
    if (initialClaim.outcome === "claimed") {
      activeReservation = initialClaim.reservation;
      if (!reservationMatches(
        activeReservation,
        input,
        walkthrough.organizationId,
        effectivePlan,
      )) {
        await releaseActiveReservation(boundary, activeReservation, "reserved");
        activeReservation = null;
        return authorizationRequired();
      }
    } else if (initialClaim.outcome === "busy") {
      if (!canonicalReady) {
        return failure(
          "storage_unavailable",
          "Audio finalization is already in progress.",
          503,
          { stage: "authorization", cause: "reservation_busy" },
        );
      }
    } else if (initialClaim.outcome === "legacy_allowed") {
      legacyAllowed = !canonicalReady;
      authorizationMode = legacyAllowed ? "legacy" : "reserved";
    } else if (!canonicalReady) {
      return authorizationRequired();
    }

    stage = "validate";
    let validationPath = canonicalReady ? canonicalPath : uploadPath;
    let validation = await boundary.validateObject({
      storagePath: validationPath,
      expectedSizeBytes: input.fileSizeBytes,
    });
    if (
      !canonicalReady &&
      !validation.ok &&
      validation.code === "object_missing"
    ) {
      validationPath = canonicalPath;
      validation = await boundary.validateObject({
        storagePath: canonicalPath,
        expectedSizeBytes: input.fileSizeBytes,
      });
      canonicalReady = validation.ok;
    }
    if (!validation.ok) {
      if (activeReservation && validation.quarantine) {
        stage = "cleanup";
        await removeRejectedUpload(boundary, validationPath);
        await releaseActiveReservation(boundary, activeReservation, "rejected");
        activeReservation = null;
      } else if (activeReservation) {
        await releaseActiveReservation(boundary, activeReservation, "reserved");
        activeReservation = null;
      }
      if (validation.code === "quota_exceeded") {
        return failure("quota_exceeded", validation.reason, 422, {
          stage: "validate",
          cause: "object_rejected",
        });
      }
      if (
        validation.code === "object_missing" ||
        validation.code === "storage_unavailable"
      ) {
        return failure("storage_unavailable", validation.reason, 503, {
          stage: "validate",
          cause: "storage_unavailable",
        });
      }
      return failure("invalid_object", validation.reason, 422, {
        stage: "validate",
        cause: "object_rejected",
      });
    }

    if (legacyAllowed) {
      stage = "authorization";
      const storageGb = storageGbFor(effectivePlan, input.personalBillingPlanId);
      const legacyReservation = await boundary.reserveLegacyQuota({
        recordingId: input.recordingId,
        ownerId: input.userId,
        organizationId: walkthrough.organizationId,
        walkthroughId: walkthrough.id,
        storagePath: uploadPath,
        contentType: input.contentType,
        expectedSizeBytes: input.fileSizeBytes,
        plan: effectivePlan,
        quotaLimitBytes:
          storageGb === null ? null : storageGb * 1024 * 1024 * 1024,
      });
      if (!legacyReservation.ok) {
        if (legacyReservation.code === "quota_exceeded") {
          return failure(
            "quota_exceeded",
            "This upload would exceed the storage limit for this workspace.",
            422,
            { stage: "authorization", cause: "object_rejected" },
          );
        }
        if (legacyReservation.code === "rate_limited") {
          return failure(
            "rate_limited",
            "Too many audio uploads are pending. Try again shortly.",
            429,
            { stage: "authorization", cause: "object_rejected" },
          );
        }
        return authorizationRequired();
      }
      const legacyClaim = await boundary.claimReservation(
        input.recordingId,
        input.userId,
      );
      if (legacyClaim.outcome === "busy") {
        return failure(
          "storage_unavailable",
          "Audio finalization is already in progress.",
          503,
          { stage: "authorization", cause: "reservation_busy" },
        );
      }
      if (legacyClaim.outcome !== "claimed") return authorizationRequired();
      activeReservation = legacyClaim.reservation;
      if (!reservationMatches(
        activeReservation,
        input,
        walkthrough.organizationId,
        effectivePlan,
      )) {
        await releaseActiveReservation(boundary, activeReservation, "reserved");
        activeReservation = null;
        return authorizationRequired();
      }
    }

    if (validation.mimeType !== input.contentType) {
      if (activeReservation) {
        stage = "cleanup";
        await removeRejectedUpload(boundary, validationPath);
        await releaseActiveReservation(boundary, activeReservation, "rejected");
        activeReservation = null;
      }
      return failure(
        "invalid_object",
        "Uploaded audio type does not match the finalization request.",
        422,
        { stage: "validate", cause: "object_rejected" },
      );
    }

    if (!canonicalReady) {
      stage = "promote";
      try {
        await boundary.promoteObject(uploadPath, canonicalPath);
      } catch {
        const promoted = await boundary.validateObject({
          storagePath: canonicalPath,
          expectedSizeBytes: input.fileSizeBytes,
        });
        if (!promoted.ok || promoted.mimeType !== input.contentType) {
          if (activeReservation) {
            await releaseActiveReservation(
              boundary,
              activeReservation,
              "reserved",
            );
            activeReservation = null;
          }
          return failure(
            "storage_unavailable",
            "Uploaded audio could not be promoted.",
            503,
            { stage: "promote", cause: "storage_unavailable" },
          );
        }
        validation = promoted;
      }
    }

    stage = "persist";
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
      if (winner?.storagePath !== canonicalPath) {
        stage = "cleanup";
        try {
          await boundary.removeObject(canonicalPath);
        } catch {
          // Cleanup remains retryable from the reservation/tombstone sweep.
        }
      }
      if (activeReservation) {
        await releaseActiveReservation(boundary, activeReservation, "rejected");
        activeReservation = null;
      }
      return recordingConflict();
    }

    stage = "authorization";
    if (activeReservation) {
      await releaseActiveReservation(boundary, activeReservation, "finalized");
      activeReservation = null;
    }

    return {
      ok: true,
      idempotent: persisted === "idempotent",
      storagePath: canonicalPath,
      sizeBytes: validation.sizeBytes,
      mimeType: validation.mimeType,
      authorizationMode,
    };
  } catch {
    if (activeReservation) {
      try {
        if (stage === "persist") {
          const [currentWalkthrough, winner] = await Promise.all([
            boundary.getWalkthrough(input.walkthroughId),
            boundary.getRecording(input.recordingId),
          ]);
          if (!currentWalkthrough && winner?.storagePath !== canonicalPath) {
            await boundary.removeObject(canonicalPath);
          }
        }
        await releaseActiveReservation(boundary, activeReservation, "reserved");
      } catch {
        // The bounded claim lease lets the sweeper recover this attempt.
      }
      activeReservation = null;
    }
    return failure(
      "persistence_failed",
      "Audio upload could not be finalized.",
      503,
      {
        stage,
        cause:
          stage === "validate" || stage === "promote"
            ? "storage_unavailable"
            : stage === "access" || stage === "lookup" || stage === "persist"
              ? "database_unavailable"
              : "unexpected",
      },
    );
  }
}

function reservationMatches(
  reservation: AudioUploadReservationIdentity | null,
  input: MobileAudioFinalizationInput,
  organizationId: string | null,
  effectivePlan: AccountPlan,
) {
  return reservation !== null &&
    reservation.status === "finalizing" &&
    Date.parse(reservation.expiresAt) > Date.now() &&
    reservation.recordingId === input.recordingId &&
    reservation.ownerId === input.userId &&
    reservation.organizationId === organizationId &&
    reservation.walkthroughId === input.walkthroughId &&
    reservation.storagePath === input.storagePath &&
    reservation.contentType === input.contentType &&
    reservation.expectedSizeBytes === input.fileSizeBytes &&
    reservation.plan === effectivePlan;
}

async function releaseActiveReservation(
  boundary: AudioFinalizationBoundary,
  reservation: AudioUploadReservationIdentity,
  status: "reserved" | "finalized" | "rejected",
) {
  await boundary.releaseReservation(
    reservation.recordingId,
    reservation.ownerId,
    status,
    reservation.claimId,
  );
}

function authorizationRequired(): AudioFinalizationResult {
  return failure(
    "authorization_required",
    "Audio upload authorization is missing or expired.",
    409,
    { stage: "authorization", cause: "reservation_missing" },
  );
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
      { stage: "authorization", cause: "invalid_request" },
    ),
  };
}

function forbidden(): AudioFinalizationResult {
  return failure(
    "forbidden",
    "Audio finalization is not allowed for this walkthrough.",
    403,
    { stage: "access", cause: "access_denied" },
  );
}

function recordingConflict(): AudioFinalizationResult {
  return failure(
    "recording_conflict",
    "Audio recording identity conflicts with an existing recording.",
    409,
    { stage: "persist", cause: "conflict" },
  );
}

function failure(
  code: Extract<AudioFinalizationResult, { ok: false }>["code"],
  reason: string,
  status: number,
  diagnostic: AudioFinalizationDiagnostic,
): Extract<AudioFinalizationResult, { ok: false }> {
  return { ok: false, code, reason, status, diagnostic };
}
