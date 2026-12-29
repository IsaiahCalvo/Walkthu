import "server-only";

import { storageGbFor, type AccountPlan, type BillingPlanId } from "@/lib/account-plan";
import {
  audioUploadStoragePath,
  canonicalAudioStoragePath,
  effectiveAudioUploadPlan,
  MAX_WALKTHROUGH_AUDIO_BYTES,
  type AudioFinalizationDiagnostic,
  type ParsedAudioFinalizationBody,
} from "@/lib/audio-upload-finalization";

const GIB = 1024 * 1024 * 1024;

export type MobileAudioUploadAuthorizationInput =
  ParsedAudioFinalizationBody & {
    userId: string;
    walkthroughId: string;
    recordingId: string;
    personalPlan: AccountPlan;
    personalBillingPlanId?: BillingPlanId;
  };

export type AudioUploadAuthorizationResult =
  | {
      ok: true;
      storagePath: string;
      uploadRequired: boolean;
      uploadToken: string | null;
      signedUploadUrl: string | null;
      reservationExpiresAt: string | null;
    }
  | {
      ok: false;
      code:
        | "forbidden"
        | "quota_exceeded"
        | "rate_limited"
        | "recording_conflict"
        | "storage_unavailable"
        | "wrong_storage_path";
      reason: string;
      status: number;
      diagnostic: AudioFinalizationDiagnostic;
    };

type AuthorizationWalkthrough = {
  id: string;
  ownerId: string;
  organizationId: string | null;
  organizationBillingStatus: string | null;
};

type AuthorizationRecording = {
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

export type AudioUploadObjectState =
  | { state: "missing" }
  | { state: "matching" }
  | { state: "mismatch" };

export type AudioQuotaReservationResult =
  | { ok: true; expiresAt: string }
  | {
      ok: false;
      code: "cleanup_pending" | "conflict" | "quota_exceeded" | "rate_limited";
    };

export type AudioUploadAuthorizationBoundary = {
  getWalkthrough: (id: string) => Promise<AuthorizationWalkthrough | null>;
  isActiveOrganizationMember: (
    organizationId: string,
    userId: string,
  ) => Promise<boolean>;
  getRecording: (id: string) => Promise<AuthorizationRecording | null>;
  inspectObject: (input: {
    storagePath: string;
    expectedSizeBytes: number;
    expectedContentType: string;
  }) => Promise<AudioUploadObjectState>;
  reserveQuota: (input: {
    recordingId: string;
    ownerId: string;
    organizationId: string | null;
    walkthroughId: string;
    storagePath: string;
    contentType: string;
    expectedSizeBytes: number;
    reservedBytes: number;
    plan: AccountPlan;
    quotaLimitBytes: number | null;
  }) => Promise<AudioQuotaReservationResult>;
  cleanupExpiredReservation: (recordingId: string) => Promise<boolean>;
  createSignedUploadAuthorization: (
    storagePath: string,
  ) => Promise<{ token: string; signedUploadUrl: string }>;
  releaseReservation: (
    recordingId: string,
    ownerId: string,
    status: "rejected",
  ) => Promise<void>;
};

export async function authorizeMobileAudioUpload(
  input: MobileAudioUploadAuthorizationInput,
  boundary: AudioUploadAuthorizationBoundary,
): Promise<AudioUploadAuthorizationResult> {
  return authorizeMobileAudioUploadAttempt(input, boundary, true);
}

async function authorizeMobileAudioUploadAttempt(
  input: MobileAudioUploadAuthorizationInput,
  boundary: AudioUploadAuthorizationBoundary,
  allowCleanupRetry: boolean,
): Promise<AudioUploadAuthorizationResult> {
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

    const plan = effectiveAudioUploadPlan({
      personalPlan: input.personalPlan,
      organizationId: walkthrough.organizationId,
      organizationBillingStatus: walkthrough.organizationBillingStatus,
    });
    const existing = await boundary.getRecording(input.recordingId);
    if (
      existing?.deletedAt ||
      (existing && !recordingMatches(existing, input, walkthrough.organizationId))
    ) {
      return conflict();
    }
    if (existing?.storagePath === canonicalPath) {
      return {
        ok: true,
        storagePath: uploadPath,
        uploadRequired: false,
        uploadToken: null,
        signedUploadUrl: null,
        reservationExpiresAt: null,
      };
    }
    if (existing?.storagePath) {
      return conflict();
    }

    let objectPath: string | null = null;
    const canonical = await boundary.inspectObject({
      storagePath: canonicalPath,
      expectedSizeBytes: input.fileSizeBytes,
      expectedContentType: input.contentType,
    });
    if (canonical.state !== "missing") {
      objectPath = canonicalPath;
    }

    if (!objectPath) {
      const staging = await boundary.inspectObject({
        storagePath: uploadPath,
        expectedSizeBytes: input.fileSizeBytes,
        expectedContentType: input.contentType,
      });
      if (staging.state !== "missing") {
        objectPath = uploadPath;
      }
    }

    const storageGb = storageGbFor(plan, input.personalBillingPlanId);
    const reservation = await boundary.reserveQuota({
      recordingId: input.recordingId,
      ownerId: input.userId,
      organizationId: walkthrough.organizationId,
      walkthroughId: walkthrough.id,
      storagePath: uploadPath,
      contentType: input.contentType,
      expectedSizeBytes: input.fileSizeBytes,
      reservedBytes: objectPath ? 0 : MAX_WALKTHROUGH_AUDIO_BYTES,
      plan,
      quotaLimitBytes: storageGb === null ? null : storageGb * GIB,
    });
    if (!reservation.ok) {
      if (reservation.code === "cleanup_pending") {
        if (
          allowCleanupRetry &&
          await boundary.cleanupExpiredReservation(input.recordingId)
        ) {
          // Cleanup can take time and changes shared state. Restart the full
          // authorization so access, membership, row identity, and object
          // state are all revalidated before a capability is signed.
          return authorizeMobileAudioUploadAttempt(input, boundary, false);
        }
        return failure(
          "storage_unavailable",
          "Expired audio upload cleanup is still in progress.",
          503,
          { stage: "cleanup", cause: "storage_unavailable" },
        );
      }
      if (reservation.code === "quota_exceeded") {
        return failure(
          "quota_exceeded",
          "This upload would exceed the storage limit for this workspace.",
          422,
          { stage: "authorization", cause: "object_rejected" },
        );
      }
      if (reservation.code === "rate_limited") {
        return failure(
          "rate_limited",
          "Too many audio uploads are pending. Try again shortly.",
          429,
          { stage: "authorization", cause: "object_rejected" },
        );
      }
      return conflict();
    }

    if (objectPath) {
      return {
        ok: true,
        storagePath: uploadPath,
        uploadRequired: false,
        uploadToken: null,
        signedUploadUrl: null,
        reservationExpiresAt: reservation.expiresAt,
      };
    }

    let signedUpload: { token: string; signedUploadUrl: string };
    try {
      signedUpload = await boundary.createSignedUploadAuthorization(uploadPath);
    } catch {
      await boundary.releaseReservation(
        input.recordingId,
        input.userId,
        "rejected",
      );
      return failure(
        "storage_unavailable",
        "Audio upload authorization is temporarily unavailable.",
        503,
        { stage: "authorization", cause: "storage_unavailable" },
      );
    }

    return {
      ok: true,
      storagePath: uploadPath,
      uploadRequired: true,
      uploadToken: signedUpload.token,
      signedUploadUrl: signedUpload.signedUploadUrl,
      reservationExpiresAt: reservation.expiresAt,
    };
  } catch {
    return failure(
      "storage_unavailable",
      "Audio upload authorization is temporarily unavailable.",
      503,
      { stage: "authorization", cause: "unexpected" },
    );
  }
}

function recordingMatches(
  recording: AuthorizationRecording,
  input: MobileAudioUploadAuthorizationInput,
  organizationId: string | null,
) {
  return recording.ownerId === input.userId &&
    (recording.organizationId === null || recording.organizationId === organizationId) &&
    recording.walkthroughId === input.walkthroughId &&
    recording.clientId === input.clientId &&
    recording.version === input.version &&
    recording.durationMs === input.durationMs &&
    Date.parse(recording.startedAt) === Date.parse(input.startedAt) &&
    recording.endedAt !== null &&
    Date.parse(recording.endedAt) === Date.parse(input.endedAt);
}

function forbidden(): AudioUploadAuthorizationResult {
  return failure(
    "forbidden",
    "Audio upload is not allowed for this walkthrough.",
    403,
    { stage: "access", cause: "access_denied" },
  );
}

function conflict(): AudioUploadAuthorizationResult {
  return failure(
    "recording_conflict",
    "Audio recording identity conflicts with an existing recording.",
    409,
    { stage: "authorization", cause: "conflict" },
  );
}

function failure(
  code: Extract<AudioUploadAuthorizationResult, { ok: false }>["code"],
  reason: string,
  status: number,
  diagnostic: AudioFinalizationDiagnostic,
): Extract<AudioUploadAuthorizationResult, { ok: false }> {
  return { ok: false, code, reason, status, diagnostic };
}
