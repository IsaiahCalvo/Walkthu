import "server-only";

import { parseAccountPlan } from "@/lib/account-plan";
import type {
  AudioQuotaReservationResult,
  AudioUploadAuthorizationBoundary,
} from "@/lib/audio-upload-authorization";
import {
  ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES,
  MAX_WALKTHROUGH_AUDIO_BYTES,
  canonicalAudioStoragePath,
  type AudioFinalizationBoundary,
} from "@/lib/audio-upload-finalization";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { validateUploadedWalkthroughObjectRange } from "@/lib/uploaded-object-validation";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function reserveQuota(
  admin: AdminClient,
  reservation: Parameters<AudioUploadAuthorizationBoundary["reserveQuota"]>[0],
): Promise<AudioQuotaReservationResult> {
  const { data, error } = await admin.rpc("reserve_audio_upload_quota", {
    p_recording_id: reservation.recordingId,
    p_owner_id: reservation.ownerId,
    p_organization_id: reservation.organizationId,
    p_walkthrough_id: reservation.walkthroughId,
    p_storage_path: reservation.storagePath,
    p_content_type: reservation.contentType,
    p_expected_size_bytes: reservation.expectedSizeBytes,
    p_reserved_bytes: reservation.reservedBytes,
    p_plan: reservation.plan,
    p_quota_limit_bytes: reservation.quotaLimitBytes,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") throw new Error("reservation_failed");
  const result = row as { outcome?: unknown; expires_at?: unknown };
  if (result.outcome === "quota_exceeded") {
    return { ok: false, code: "quota_exceeded" };
  }
  if (result.outcome === "cleanup_pending") {
    return { ok: false, code: "cleanup_pending" };
  }
  if (result.outcome !== "reserved" || typeof result.expires_at !== "string") {
    return { ok: false, code: "conflict" };
  }
  return { ok: true, expiresAt: result.expires_at };
}

export function createSupabaseAudioFinalizationBoundary(input: {
  admin: AdminClient;
  fetchImpl?: typeof fetch;
}): AudioFinalizationBoundary {
  const getRecording = createRecordingReader(input.admin);

  return {
    getWalkthrough: (id) => getWalkthrough(input.admin, id),
    isActiveOrganizationMember: (organizationId, userId) =>
      isActiveOrganizationMember(input.admin, organizationId, userId),
    getRecording,
    async claimReservation(recordingId, ownerId) {
      const { data, error } = await input.admin.rpc(
        "claim_audio_upload_reservation",
        { p_recording_id: recordingId, p_owner_id: ownerId },
      );
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row !== "object") throw new Error("claim_failed");
      const value = row as Record<string, unknown>;
      if (
        value.outcome === "busy" ||
        value.outcome === "legacy_allowed" ||
        value.outcome === "missing"
      ) {
        return { outcome: value.outcome };
      }
      if (
        value.outcome !== "claimed" ||
        typeof value.out_recording_id !== "string" ||
        typeof value.out_owner_id !== "string" ||
        (value.out_organization_id !== null &&
          typeof value.out_organization_id !== "string") ||
        typeof value.out_walkthrough_id !== "string" ||
        typeof value.out_storage_path !== "string" ||
        typeof value.out_content_type !== "string" ||
        typeof value.out_plan !== "string" ||
        typeof value.out_expires_at !== "string" ||
        typeof value.out_claim_id !== "string"
      ) {
        throw new Error("claim_failed");
      }
      return {
        outcome: "claimed" as const,
        reservation: {
          recordingId: value.out_recording_id,
          ownerId: value.out_owner_id,
          organizationId: value.out_organization_id,
          walkthroughId: value.out_walkthrough_id,
          storagePath: value.out_storage_path,
          contentType: value.out_content_type,
          expectedSizeBytes: Number(value.out_expected_size_bytes),
          plan: parseAccountPlan(value.out_plan),
          status: "finalizing" as const,
          expiresAt: value.out_expires_at,
          claimId: value.out_claim_id,
        },
      };
    },
    async reserveLegacyQuota(reservation) {
      const result = await reserveQuota(input.admin, {
        ...reservation,
        reservedBytes: 0,
      });
      return result.ok ? { ok: true } : result;
    },
    validateObject({ storagePath, expectedSizeBytes }) {
      return validateUploadedWalkthroughObjectRange({
        supabase: input.admin,
        storagePath,
        maxBytes: MAX_WALKTHROUGH_AUDIO_BYTES,
        expectedSizeBytes,
        allowedMimeTypes: ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES,
        fetchImpl: input.fetchImpl,
      });
    },
    async persistRecording(recording) {
      const existing = await getRecording(recording.recordingId);
      if (existing) {
        if (
          existing.deletedAt !== null ||
          existing.ownerId !== recording.userId ||
          existing.walkthroughId !== recording.walkthroughId ||
          (existing.organizationId !== null &&
            existing.organizationId !== recording.organizationId) ||
          !recordingMetadataMatches(existing, recording)
        ) {
          return "conflict";
        }
        if (existing.storagePath === recording.storagePath) {
          if (existing.organizationId !== recording.organizationId) {
            const { data, error } = await input.admin
              .from("audio_recordings")
              .update({ organization_id: recording.organizationId })
              .eq("id", recording.recordingId)
              .eq("owner_id", recording.userId)
              .eq("walkthrough_id", recording.walkthroughId)
              .is("organization_id", null)
              .eq("storage_path", recording.storagePath)
              .select("id")
              .maybeSingle();
            if (error) throw error;
            if (!data) return reconcileRecording(getRecording, recording);
          }
          return "idempotent";
        }
        if (existing.storagePath) return "conflict";

        const { data, error } = await input.admin
          .from("audio_recordings")
          .update(audioRecordingValues(recording))
          .eq("id", recording.recordingId)
          .eq("owner_id", recording.userId)
          .eq("walkthrough_id", recording.walkthroughId)
          .is("deleted_at", null)
          .is("storage_path", null)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (data) return "attached";
        return reconcileRecording(getRecording, recording);
      }

      const { error } = await input.admin.from("audio_recordings").insert({
        id: recording.recordingId,
        owner_id: recording.userId,
        ...audioRecordingValues(recording),
      });
      if (!error) return "attached";
      if (error.code !== "23505") throw error;
      return reconcileRecording(getRecording, recording);
    },
    removeObject: (storagePath) => removeObject(input.admin, storagePath),
    async promoteObject(uploadPath, storagePath) {
      const { error } = await input.admin.storage
        .from("walkthrough-assets")
        .move(uploadPath, storagePath);
      if (error) throw error;
    },
    releaseReservation: (recordingId, ownerId, status, claimId) =>
      releaseReservation(
        input.admin,
        recordingId,
        ownerId,
        status,
        claimId,
      ),
  };
}

export function createSupabaseAudioUploadAuthorizationBoundary(input: {
  admin: AdminClient;
}): AudioUploadAuthorizationBoundary {
  const getRecording = createRecordingReader(input.admin);
  return {
    getWalkthrough: (id) => getWalkthrough(input.admin, id),
    isActiveOrganizationMember: (organizationId, userId) =>
      isActiveOrganizationMember(input.admin, organizationId, userId),
    getRecording,
    inspectObject: (object) => inspectObject(input.admin, object),
    async reserveQuota(reservation) {
      const first = await reserveQuota(input.admin, reservation);
      if (!first.ok && first.code === "cleanup_pending") {
        const cleaned = await cleanupAudioUploadReservation(
          input.admin,
          reservation.recordingId,
        );
        if (cleaned.failed === 0) {
          return reserveQuota(input.admin, reservation);
        }
      }
      return first;
    },
    async createSignedUploadAuthorization(storagePath) {
      const { data, error } = await input.admin.storage
        .from("walkthrough-assets")
        .createSignedUploadUrl(storagePath, { upsert: false });
      if (error || !data?.token) throw error ?? new Error("upload_signing_failed");
      return { token: data.token, signedUploadUrl: data.signedUrl };
    },
    releaseReservation: (recordingId, ownerId, status) =>
      rejectUnclaimedReservation(input.admin, recordingId, ownerId, status),
  };
}

export async function cleanupExpiredAudioUploadReservations(
  admin: AdminClient,
  limit = 25,
): Promise<{ expired: number; cleaned: number; failed: number }> {
  const { data, error } = await admin.rpc("expire_audio_upload_reservations", {
    p_limit: limit,
  });
  if (error) return { expired: 0, cleaned: 0, failed: 1 };
  return cleanupReservationRows(admin, Array.isArray(data) ? data : []);
}

export async function cleanupAudioUploadReservation(
  admin: AdminClient,
  recordingId: string,
): Promise<{ expired: number; cleaned: number; failed: number }> {
  const { data, error } = await admin.rpc("expire_audio_upload_reservation", {
    p_recording_id: recordingId,
  });
  if (error) return { expired: 0, cleaned: 0, failed: 1 };
  return cleanupReservationRows(admin, Array.isArray(data) ? data : []);
}

async function cleanupReservationRows(
  admin: AdminClient,
  rows: unknown[],
): Promise<{ expired: number; cleaned: number; failed: number }> {
  let cleaned = 0;
  let failed = 0;

  for (const value of rows) {
    if (!value || typeof value !== "object") continue;
    const row = value as {
      recording_id?: unknown;
      owner_id?: unknown;
      walkthrough_id?: unknown;
      storage_path?: unknown;
      content_type?: unknown;
    };
    if (
      typeof row.recording_id !== "string" ||
      typeof row.owner_id !== "string" ||
      typeof row.walkthrough_id !== "string" ||
      typeof row.storage_path !== "string" ||
      typeof row.content_type !== "string"
    ) {
      failed += 1;
      continue;
    }

    const { data: recording, error: recordingError } = await admin
      .from("audio_recordings")
      .select("storage_path")
      .eq("id", row.recording_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (recordingError) {
      failed += 1;
      continue;
    }
    const canonicalPath = canonicalAudioStoragePath({
      userId: row.owner_id,
      walkthroughId: row.walkthrough_id,
      recordingId: row.recording_id,
      contentType: row.content_type,
    });
    const paths = recording?.storage_path === canonicalPath
      ? [row.storage_path]
      : [row.storage_path, canonicalPath];
    const { error: removeError } = await admin.storage
      .from("walkthrough-assets")
      .remove(paths);
    if (removeError) {
      failed += 1;
    } else {
      const { error: deleteError } = await admin
        .from("audio_upload_reservations")
        .delete()
        .eq("recording_id", row.recording_id)
        .eq("owner_id", row.owner_id)
        .eq("status", "expired");
      if (deleteError) {
        failed += 1;
      } else {
        cleaned += 1;
      }
    }
  }

  return { expired: rows.length, cleaned, failed };
}

function createRecordingReader(admin: AdminClient) {
  const getRecording: AudioFinalizationBoundary["getRecording"] = async (id) => {
    const { data, error } = await admin
      .from("audio_recordings")
      .select(
        "id,owner_id,organization_id,walkthrough_id,storage_path,client_id,version,duration_ms,started_at,ended_at,deleted_at",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? {
          id: data.id,
          ownerId: data.owner_id,
          organizationId: data.organization_id,
          walkthroughId: data.walkthrough_id,
          storagePath: data.storage_path,
          clientId: data.client_id,
          version: data.version,
          durationMs: data.duration_ms,
          startedAt: data.started_at,
          endedAt: data.ended_at,
          deletedAt: data.deleted_at,
        }
      : null;
  };
  return getRecording;
}

async function getWalkthrough(admin: AdminClient, id: string) {
  const { data, error } = await admin
    .from("walkthroughs")
    .select("id,owner_id,organization_id,organizations(billing_status)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  const organization = Array.isArray(data?.organizations)
    ? data?.organizations[0]
    : data?.organizations;
  return data
    ? {
        id: data.id,
        ownerId: data.owner_id,
        organizationId: data.organization_id,
        organizationBillingStatus:
          organization && typeof organization.billing_status === "string"
            ? organization.billing_status
            : null,
      }
    : null;
}

async function isActiveOrganizationMember(
  admin: AdminClient,
  organizationId: string,
  userId: string,
) {
  const { data, error } = await admin
    .from("organization_members")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function inspectObject(
  admin: AdminClient,
  input: {
    storagePath: string;
    expectedSizeBytes: number;
    expectedContentType: string;
  },
) {
  const separator = input.storagePath.lastIndexOf("/");
  if (separator <= 0) return { state: "missing" as const };
  const folder = input.storagePath.slice(0, separator);
  const filename = input.storagePath.slice(separator + 1);
  const { data, error } = await admin.storage
    .from("walkthrough-assets")
    .list(folder, { limit: 10, search: filename });
  if (error) throw error;
  const object = data?.find((entry) => entry.name === filename);
  if (!object) return { state: "missing" as const };
  const size = Number(object.metadata?.size);
  const mime = normalizeMimeType(
    object.metadata?.mimetype ??
      object.metadata?.mimeType ??
      object.metadata?.contentType,
  );
  return size === input.expectedSizeBytes && mime === input.expectedContentType
    ? { state: "matching" as const }
    : { state: "mismatch" as const };
}

async function removeObject(admin: AdminClient, storagePath: string) {
  const { error } = await admin.storage
    .from("walkthrough-assets")
    .remove([storagePath]);
  if (error) throw error;
}

async function releaseReservation(
  admin: AdminClient,
  recordingId: string,
  ownerId: string,
  status: "reserved" | "finalized" | "rejected",
  claimId: string,
) {
  const { data, error } = await admin.rpc(
    "release_audio_upload_reservation_claim",
    {
      p_recording_id: recordingId,
      p_owner_id: ownerId,
      p_claim_id: claimId,
      p_status: status,
    },
  );
  if (error || data !== true) throw error ?? new Error("claim_release_failed");
}

async function rejectUnclaimedReservation(
  admin: AdminClient,
  recordingId: string,
  ownerId: string,
  status: "rejected",
) {
  const { error } = await admin
    .from("audio_upload_reservations")
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("recording_id", recordingId)
    .eq("owner_id", ownerId)
    .in("status", ["reserved", "finalized", "rejected"]);
  if (error) throw error;
}

function audioRecordingValues(input: {
  organizationId: string | null;
  walkthroughId: string;
  clientId: string;
  version: number;
  storagePath: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
}) {
  return {
    organization_id: input.organizationId,
    walkthrough_id: input.walkthroughId,
    client_id: input.clientId,
    version: input.version,
    storage_path: input.storagePath,
    duration_ms: input.durationMs,
    started_at: input.startedAt,
    ended_at: input.endedAt,
  };
}

async function reconcileRecording(
  getRecording: AudioFinalizationBoundary["getRecording"],
  input: {
    userId: string;
    walkthroughId: string;
    recordingId: string;
    storagePath: string;
    organizationId: string | null;
    clientId: string;
    version: number;
    durationMs: number;
    startedAt: string;
    endedAt: string;
  },
) {
  const current = await getRecording(input.recordingId);
  return current?.deletedAt === null &&
    current.ownerId === input.userId &&
    current.walkthroughId === input.walkthroughId &&
    current.storagePath === input.storagePath &&
    current.organizationId === input.organizationId &&
    recordingMetadataMatches(current, input)
    ? "idempotent" as const
    : "conflict" as const;
}

function recordingMetadataMatches(
  recording: {
    clientId: string;
    version: number;
    durationMs: number | null;
    startedAt: string;
    endedAt: string | null;
  },
  input: {
    clientId: string;
    version: number;
    durationMs: number;
    startedAt: string;
    endedAt: string;
  },
) {
  return recording.clientId === input.clientId &&
    recording.version === input.version &&
    recording.durationMs === input.durationMs &&
    sameTimestamp(recording.startedAt, input.startedAt) &&
    sameTimestamp(recording.endedAt, input.endedAt);
}

function sameTimestamp(left: string | null, right: string | null) {
  return left !== null && right !== null && Date.parse(left) === Date.parse(right);
}

function normalizeMimeType(value: unknown) {
  if (typeof value !== "string") return null;
  return value.split(";")[0]?.trim().toLowerCase() || null;
}
