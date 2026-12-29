"use server";

import { randomUUID } from "node:crypto";
import {
  clampedRecordingEnd,
  computePausedDurationMs,
  isRecordingDeletionMode,
  type RecordingDeletionMode,
  MAX_UPLOAD_BYTES,
} from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import { dbErrorReason } from "@/lib/db-error-reason";
import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import {
  endWalkthroughRecording,
  type EndWalkthroughRecordingInput,
  type EndWalkthroughRecordingResult,
} from "@/lib/end-walkthrough-recording";
import { endStaleRecordings } from "@/lib/stale-recordings";
import {
  saveOfflineRecording,
  type SaveOfflineRecordingInput,
  type SaveOfflineRecordingResult,
} from "@/lib/save-offline-recording";
import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
} from "@/lib/observability";
import { isServerTrouble } from "@/lib/server-trouble";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { authorizeMobileAudioUpload } from "@/lib/audio-upload-authorization";
import {
  audioUploadStoragePath,
  finalizeMobileAudioUpload,
} from "@/lib/audio-upload-finalization";
import {
  createSupabaseAudioFinalizationBoundary,
  createSupabaseAudioUploadAuthorizationBoundary,
} from "@/lib/supabase-audio-upload-finalization";
import { resolveR2ReadUrl } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";

// Audio lifecycle actions return typed results instead of redirecting. Mobile
// owns durable capture/upload; these actions manage server lifecycle rows,
// browser finalization, and per-node ranges.

export type StartWalkthroughRecordingInput = { walkthroughId: string };
export type StartWalkthroughRecordingResult =
  // `existingStartedAt` is set only when the take was already open: the
  // person's other screen is recording it, and a second mic must not join
  // it (#597).
  | { ok: true; recordingId: string; existingStartedAt?: string }
  | { ok: false; reason: string };

const ACTIVE_RECORDING_CONFLICT_REASON =
  "Another collaborator is currently recording this walkthrough.";

function resolveActiveRecording(
  recording: { id: string; owner_id: string; started_at?: string },
  userId: string,
): StartWalkthroughRecordingResult {
  if (recording.owner_id !== userId) {
    return { ok: false, reason: ACTIVE_RECORDING_CONFLICT_REASON };
  }
  return { ok: true, recordingId: recording.id, existingStartedAt: recording.started_at };
}

export async function startWalkthroughRecordingAction(
  input: StartWalkthroughRecordingInput,
): Promise<StartWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  // KAL-820: a take left open by a crashed tab would hold the unique index
  // for good. Close any over three hours old first. Best effort: without
  // the service role (local dev) the old row simply stays.
  try {
    await endStaleRecordings(createSupabaseAdminClient(), {
      walkthroughId: access.walkthroughId,
      limit: 5,
    });
  } catch {
    // ignore
  }

  // The unique index is the concurrency boundary; this pre-check only avoids
  // an expected violation for ordinary repeat clicks.
  const existing = await findActiveWalkthroughRecording(
    supabase,
    access.walkthroughId,
  );
  if (existing) {
    return resolveActiveRecording(existing, user.id);
  }

  const recordingId = randomUUID();
  const { data, error } = await supabase
    .from("audio_recordings")
    .insert({
      id: recordingId,
      owner_id: user.id,
      organization_id: access.organizationId,
      walkthrough_id: access.walkthroughId,
      client_id: randomUUID(),
      started_at: new Date().toISOString(),
      // storage_path stays NULL until validated bytes are finalized.
    })
    .select("id")
    .single();
  if (error?.code === "23505") {
    const racedRecording = await findActiveWalkthroughRecording(
      supabase,
      access.walkthroughId,
    );
    if (racedRecording) {
      return resolveActiveRecording(racedRecording, user.id);
    }
  }
  if (error || !data) {
    return { ok: false, reason: "Could not start recording." };
  }

  // The viewer top bar uses `router.refresh()` to pick up the new state. A
  // revalidation here would remount the canvas and pin layers unnecessarily.
  return { ok: true, recordingId: data.id };
}

export type {
  EndWalkthroughRecordingInput,
  EndWalkthroughRecordingResult,
} from "@/lib/end-walkthrough-recording";

export type { SaveOfflineRecordingInput, SaveOfflineRecordingResult };

/** Adds the row for a take recorded with no connection (#571). */
export async function saveOfflineRecordingAction(
  input: SaveOfflineRecordingInput,
): Promise<SaveOfflineRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();
  return saveOfflineRecording({ supabase, userId: user.id, input });
}

export async function endWalkthroughRecordingAction(
  input: EndWalkthroughRecordingInput,
): Promise<EndWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();
  return endWalkthroughRecording({ supabase, userId: user.id, input });
}

export type PauseWalkthroughRecordingInput = {
  recordingId: string;
  /**
   * When Pause was pressed (#571). The device pauses at once and tells the
   * server later if it was offline; this keeps the pause at the press. Kept
   * between the start and now.
   */
  at?: string;
};
export type PauseWalkthroughRecordingResult =
  { ok: true } | { ok: false; reason: string };

export async function pauseWalkthroughRecordingAction(
  input: PauseWalkthroughRecordingInput,
): Promise<PauseWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, started_at, ended_at, paused_at")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return {
      ok: false,
      reason: lookupErr ? "Could not load recording." : "Recording not found.",
    };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
    allowLocked: true,
  });
  if (!access) return { ok: false, reason: "Recording not found." };
  if (row.ended_at)
    return { ok: false, reason: "Recording has already ended." };
  if (row.paused_at) return { ok: true };

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      paused_at: clampedRecordingEnd({
        requested: input.at,
        startedAt: row.started_at,
        now: new Date(),
      }).toISOString(),
    })
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId);
  if (updateErr) return { ok: false, reason: dbErrorReason(updateErr, "Couldn’t pause the recording. Try again.") };
  return { ok: true };
}

export type ResumeWalkthroughRecordingInput = {
  recordingId: string;
  /** When Resume was pressed (#571); kept between the pause and now. */
  at?: string;
};
export type ResumeWalkthroughRecordingResult =
  { ok: true; pausedDurationMs: number } | { ok: false; reason: string };

export async function resumeWalkthroughRecordingAction(
  input: ResumeWalkthroughRecordingInput,
): Promise<ResumeWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, started_at, ended_at, paused_at, paused_duration_ms")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
    allowLocked: true,
  });
  if (!access) return { ok: false, reason: "Recording not found." };
  if (row.ended_at)
    return { ok: false, reason: "Recording has already ended." };

  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: clampedRecordingEnd({
      requested: input.at,
      startedAt: row.paused_at ?? row.started_at,
      now: new Date(),
    }),
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId);
  if (updateErr) return { ok: false, reason: dbErrorReason(updateErr, "Couldn’t resume the recording. Try again.") };
  return { ok: true, pausedDurationMs };
}

// Web audio capture (Walkthrough-scoped). The browser MediaRecorder produces
// a single Opus/WebM (or mp4 on Safari) blob on Stop; this action grants a
// signed PUT URL for an immutable staging object. The companion attach action
// range-validates and promotes it to the canonical recording path before the
// row is attached. Mobile uses the same staging-to-canonical invariant.
const SIGNED_READ_URL_TTL_SECONDS = 15 * 60;
const ALLOWED_WALKTHROUGH_AUDIO_MIME = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
]);

function mimeToExt(mime: string): string {
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/mp4" || mime === "audio/x-m4a" || mime === "audio/aac")
    return "m4a";
  if (mime === "audio/wav") return "wav";
  if (mime === "audio/webm") return "webm";
  if (mime === "image/svg+xml") return "svg";
  if (mime === "image/jpeg") return "jpg";
  if (mime.startsWith("image/")) return mime.slice("image/".length);
  if (mime.startsWith("video/")) return mime.slice("video/".length);
  return "";
}

/** The size the finished upload of a recording was reserved at, if known. */
async function attachedAudioSizeBytes(
  recordingId: string,
  ownerId: string,
): Promise<number | null> {
  try {
    const { data } = await createSupabaseAdminClient()
      .from("audio_upload_reservations")
      .select("expected_size_bytes")
      .eq("recording_id", recordingId)
      .eq("owner_id", ownerId)
      .eq("status", "finalized")
      .maybeSingle();
    const size = Number(data?.expected_size_bytes);
    return Number.isFinite(size) && size > 0 ? size : null;
  } catch {
    return null;
  }
}

export type CreateWalkthroughRecordingUploadUrlInput = {
  recordingId: string;
  mimeType: string;
  sizeBytes: number;
};
export type CreateWalkthroughRecordingUploadUrlResult =
  | {
      ok: true;
      uploadRequired: boolean;
      uploadUrl: string | null;
      storagePath: string;
      mimeType: string;
    }
  // `attachedStoragePath`: the take already has its audio. A retry after a
  // reply that never arrived lands here, and the upload is done (#598).
  // `attachedSizeBytes` is that copy's size (null if unknown), so the device
  // can tell its own bytes from a different take's.
  // `retryable`: the server failed on its side, or is busy, so a later try
  // can work (as when attaching, #598).
  | {
      ok: false;
      reason: string;
      retryable?: true;
      attachedStoragePath?: string;
      attachedSizeBytes?: number | null;
    };

export async function createWalkthroughRecordingUploadUrlAction(
  input: CreateWalkthroughRecordingUploadUrlInput,
): Promise<CreateWalkthroughRecordingUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId)
    return { ok: false, reason: "Missing recording reference." };
  if (input.sizeBytes <= 0) return { ok: false, reason: "Empty audio." };
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "Audio too large (the most is 50 MB)." };
  }

  const bareType = (input.mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_WALKTHROUGH_AUDIO_MIME.has(bareType)) {
    return { ok: false, reason: "Unsupported audio MIME." };
  }
  const ext = mimeToExt(bareType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select(
      "id,owner_id,organization_id,walkthrough_id,storage_path,client_id,version,duration_ms,started_at,ended_at",
    )
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: lookupErr ? "error" : "warn",
      message: "Could not create walkthrough recording upload URL.",
      context: {
        userId: user.id,
        workflowId: input.recordingId,
      },
      metadata: {
        reason: lookupErr ? "recording_lookup_failed" : "recording_not_found",
      },
      error: lookupErr,
    });
    return lookupErr && isServerTrouble(lookupErr)
      ? { ok: false, reason: "Recording not found.", retryable: true }
      : { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    permission: "write",
    allowLocked: true,
  });
  // The KAL-321 upload capability is bound to the capture actor's immutable
  // recording identity even though workspace members may edit its metadata.
  if (!access || rec.owner_id !== user.id) {
    return { ok: false, reason: "Recording upload is not allowed." };
  }
  if (rec.storage_path) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: "warn",
      message: "Recording already has audio attached.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: "storage_path_exists",
      },
    });
    return {
      ok: false,
      reason: "Recording already has audio attached.",
      attachedStoragePath: rec.storage_path,
      attachedSizeBytes: await attachedAudioSizeBytes(rec.id, user.id),
    };
  }

  const storagePath = audioUploadStoragePath({
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    recordingId: rec.id,
    contentType: bareType,
  });
  if (
    rec.ended_at === null ||
    rec.duration_ms === null ||
    typeof rec.started_at !== "string"
  ) {
    return { ok: false, reason: "Recording has not finished." };
  }

  const admin = createSupabaseAdminClient();
  const authorization = await authorizeMobileAudioUpload(
    {
      userId: user.id,
      walkthroughId: rec.walkthrough_id,
      recordingId: rec.id,
      clientId: rec.client_id,
      version: rec.version,
      storagePath,
      contentType: bareType,
      fileSizeBytes: input.sizeBytes,
      durationMs: rec.duration_ms,
      startedAt: rec.started_at,
      endedAt: rec.ended_at,
      personalPlan: user.accountPlan,
      personalBillingPlanId: user.billingPlanId,
    },
    createSupabaseAudioUploadAuthorizationBoundary({ admin }),
  );
  if (!authorization.ok) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: authorization.status >= 500 ? "error" : "warn",
      message: "Could not authorize walkthrough recording upload.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: authorization.code,
        stage: authorization.diagnostic.stage,
        cause: authorization.diagnostic.cause,
      },
    });
    return authorization.status >= 500 || authorization.status === 429
      ? { ok: false, reason: authorization.reason, retryable: true }
      : { ok: false, reason: authorization.reason };
  }

  emitObservabilityEvent({
    name: OBSERVABILITY_EVENTS.audioUploadUrlCreated,
    severity: "info",
    message: "Created walkthrough recording upload URL.",
    context: {
      userId: user.id,
      workflowId: rec.id,
      walkthroughId: rec.walkthrough_id,
    },
    metadata: {
      bucket: "walkthrough-assets",
      mimeType: bareType,
      sizeBytes: input.sizeBytes,
    },
  });

  return {
    ok: true,
    uploadRequired: authorization.uploadRequired,
    uploadUrl: authorization.signedUploadUrl,
    storagePath,
    mimeType: bareType,
  };
}

export type AttachWalkthroughRecordingStoragePathInput = {
  recordingId: string;
  storagePath: string;
};
export type AttachWalkthroughRecordingStoragePathResult =
  | { ok: true }
  // `retryable`: the server failed on its side (storage or the database
  // busy or down, a finalization still running), so a later try can work
  // (#598).
  | { ok: false; reason: string; retryable?: true };

export async function attachWalkthroughRecordingStoragePathAction(
  input: AttachWalkthroughRecordingStoragePathInput,
): Promise<AttachWalkthroughRecordingStoragePathResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId || !input.storagePath) {
    return { ok: false, reason: "Missing recording or storage reference." };
  }

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select(
      "id,owner_id,storage_path,walkthrough_id,client_id,version,duration_ms,started_at,ended_at",
    )
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: lookupErr ? "error" : "warn",
      message: "Could not attach walkthrough recording storage path.",
      context: {
        userId: user.id,
        workflowId: input.recordingId,
      },
      metadata: {
        reason: lookupErr ? "recording_lookup_failed" : "recording_not_found",
      },
      error: lookupErr,
    });
    return { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    permission: "write",
    allowLocked: true,
  });
  if (!access || rec.owner_id !== user.id) {
    return { ok: false, reason: "Recording upload is not allowed." };
  }
  const admin = createSupabaseAdminClient();
  const { data: reservation, error: reservationError } = await admin
    .from("audio_upload_reservations")
    .select("storage_path,content_type,expected_size_bytes")
    .eq("recording_id", rec.id)
    .eq("owner_id", user.id)
    .in("status", ["reserved", "finalized"])
    .maybeSingle();
  if (reservationError || (!reservation && !rec.storage_path)) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: reservationError ? "error" : "warn",
      message: "Audio upload authorization is missing.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: reservationError
          ? "reservation_lookup_failed"
          : "authorization_missing",
      },
    });
    return { ok: false, reason: "Audio upload authorization is missing." };
  }
  const contentType =
    reservation?.content_type ?? mimeForAudioUploadPath(input.storagePath);
  if (
    !contentType ||
    (reservation && reservation.storage_path !== input.storagePath) ||
    rec.duration_ms === null ||
    rec.ended_at === null
  ) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "warn",
      message: "Rejected mismatched walkthrough recording storage path.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: { reason: "path_mismatch" },
    });
    return { ok: false, reason: "Storage path does not match recording." };
  }
  const result = await finalizeMobileAudioUpload(
    {
      userId: user.id,
      walkthroughId: rec.walkthrough_id,
      recordingId: rec.id,
      clientId: rec.client_id,
      version: rec.version,
      storagePath: input.storagePath,
      contentType,
      fileSizeBytes: Number(reservation?.expected_size_bytes ?? 1),
      durationMs: rec.duration_ms,
      startedAt: rec.started_at,
      endedAt: rec.ended_at,
      personalPlan: user.accountPlan,
      personalBillingPlanId: user.billingPlanId,
    },
    createSupabaseAudioFinalizationBoundary({ admin }),
  );
  if (!result.ok) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: result.status >= 500 ? "error" : "warn",
      message: "Walkthrough recording finalization failed.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: result.code,
        stage: result.diagnostic.stage,
        cause: result.diagnostic.cause,
      },
    });
    return result.status >= 500
      ? { ok: false, reason: result.reason, retryable: true }
      : { ok: false, reason: result.reason };
  }
  return { ok: true };
}

export type DeleteWalkthroughRecordingInput = {
  recordingId: string;
  /** Older callers send no mode; they keep the old audio-and-derived delete. */
  mode?: RecordingDeletionMode;
};
export type DeleteWalkthroughRecordingResult =
  { ok: true } | { ok: false; reason: string };

export async function deleteWalkthroughRecordingAction(
  input: DeleteWalkthroughRecordingInput,
): Promise<DeleteWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }
  const mode = input.mode ?? "audio_and_derived";
  if (!isRecordingDeletionMode(mode)) {
    return { ok: false, reason: "Choose how to delete the recording." };
  }

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, storage_path")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: lookupErr ? "error" : "warn",
      message: "Could not delete walkthrough recording.",
      context: {
        userId: user.id,
        workflowId: input.recordingId,
      },
      metadata: {
        reason: lookupErr ? "recording_lookup_failed" : "recording_not_found",
      },
      error: lookupErr,
    });
    return { ok: false, reason: "Recording deletion is not allowed." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    permission: "write",
  });
  if (!access) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: "warn",
      message: "Could not delete walkthrough recording.",
      context: {
        userId: user.id,
        workflowId: rec.id,
      },
      metadata: {
        reason: "recording_access_denied",
      },
    });
    return { ok: false, reason: "Recording deletion is not allowed." };
  }

  // One trusted transaction records a 30-day undo tombstone, cancels any
  // reservation/finalization lease, and hides the rows the chosen mode
  // covers. The audio-and-derived delete keeps using the two-argument call so
  // it works before and after the KAL-387 migration is applied.
  const admin = createSupabaseAdminClient();
  const { data: scheduled, error: scheduleError } = await admin.rpc(
    "schedule_audio_recording_deletion",
    mode === "audio_and_derived"
      ? { p_recording_id: rec.id, p_actor_id: user.id }
      : { p_recording_id: rec.id, p_actor_id: user.id, p_mode: mode },
  );
  if (scheduleError || scheduled !== true) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: "error",
      message: "Could not schedule walkthrough recording deletion.",
      context: { userId: user.id, workflowId: rec.id },
      metadata: { reason: "recording_schedule_failed" },
      error: scheduleError,
    });
    return { ok: false, reason: "Recording deletion could not be scheduled." };
  }

  emitObservabilityEvent({
    name: OBSERVABILITY_EVENTS.audioRecordingDeleted,
    severity: "info",
    message: "Deleted walkthrough recording.",
    context: {
      userId: user.id,
      workflowId: rec.id,
    },
    metadata: {
      hadStoragePath: Boolean(rec.storage_path),
      cleanupDeferred: true,
      mode,
    },
  });

  return { ok: true };
}

function mimeForAudioUploadPath(storagePath: string) {
  if (storagePath.endsWith(".webm")) return "audio/webm";
  if (storagePath.endsWith(".m4a")) return "audio/mp4";
  if (storagePath.endsWith(".mp3")) return "audio/mpeg";
  if (storagePath.endsWith(".wav")) return "audio/wav";
  return null;
}

export type AttachNodeAudioRangeInput = {
  recordingId: string;
  nodeId: string;
  startMs: number;
  endMs?: number | null;
};
export type AttachNodeAudioRangeResult =
  { ok: true; rangeId: string } | { ok: false; reason: string };

export async function attachNodeAudioRangeAction(
  input: AttachNodeAudioRangeInput,
): Promise<AttachNodeAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId || !input.nodeId) {
    return { ok: false, reason: "Missing recording or node reference." };
  }
  if (!Number.isFinite(input.startMs) || input.startMs < 0) {
    return { ok: false, reason: "Invalid startMs." };
  }
  if (
    input.endMs !== undefined &&
    input.endMs !== null &&
    (!Number.isFinite(input.endMs) || input.endMs < input.startMs)
  ) {
    return { ok: false, reason: "Invalid endMs." };
  }

  // Resolve both rows and enforce one writable walkthrough boundary.
  const { data: rec, error: recErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (recErr || !rec) {
    return { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Recording not found." };

  // Sanity-check the node belongs to the same walkthrough.
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (nodeErr || !node) {
    return { ok: false, reason: "Node not found." };
  }
  if (node.walkthrough_id !== rec.walkthrough_id) {
    return {
      ok: false,
      reason: "Node and recording belong to different walkthroughs.",
    };
  }

  const endMs = input.endMs ?? null;
  const durationMs = endMs === null ? null : Math.max(0, endMs - input.startMs);
  const rangeId = randomUUID();

  const { data, error } = await supabase
    .from("audio_ranges")
    .insert({
      id: rangeId,
      owner_id: user.id,
      organization_id: access.organizationId,
      walkthrough_id: rec.walkthrough_id,
      recording_id: input.recordingId,
      node_id: input.nodeId,
      start_ms: input.startMs,
      end_ms: endMs,
      duration_ms: durationMs,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, reason: dbErrorReason(error, "Couldn’t save the audio range. Try again.") };
  }

  return { ok: true, rangeId: data.id };
}

// Playback timeline and audio-range actions.

export type GetSignedReadUrlForRecordingInput = { recordingId: string };
export type GetSignedReadUrlForRecordingResult =
  { ok: true; signedReadUrl: string } | { ok: false; reason: string };

/**
 * Create a short-lived read URL for an `audio_recordings.storage_path`.
 *
 * Recordings live in `audio_recordings`, NOT `media_assets`, so the existing
 * `getSignedReadUrlForMediaAssetAction` cannot be reused — it queries
 * `media_assets` by id.
 *
 * Returns `{ ok: false }` if the recording row exists but has no
 * `storage_path` while capture/upload is still pending.
 */
export async function getSignedReadUrlForRecordingAction(
  input: GetSignedReadUrlForRecordingInput,
): Promise<GetSignedReadUrlForRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("storage_path,walkthrough_id")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: "Recording not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Recording not found." };
  if (!row.storage_path) {
    return {
      ok: false,
      reason: "Recording has no audio file yet.",
    };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_READ_URL_TTL_SECONDS);
  if (signErr || !signed) {
    return {
      ok: false,
      reason: dbErrorReason(signErr, "Couldn’t open the recording. Try again."),
    };
  }

  // The user's own client signed the path above (the access check), so the
  // Cloudflare R2 copy may stand in for it; with none, Supabase as before.
  const r2Url = await resolveR2ReadUrl(
    row.storage_path,
    SIGNED_READ_URL_TTL_SECONDS,
  ).catch(() => null);
  return { ok: true, signedReadUrl: r2Url ?? signed.signedUrl };
}

export type DeleteAudioRangeInput = { rangeId: string };
export type DeleteAudioRangeResult =
  { ok: true } | { ok: false; reason: string };

/**
 * Soft-delete an `audio_ranges` row while preserving its offline replay
 * identity.
 */
export async function deleteAudioRangeAction(
  input: DeleteAudioRangeInput,
): Promise<DeleteAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.rangeId) {
    return { ok: false, reason: "Missing range reference." };
  }

  const { data: row, error: lookupError } = await supabase
    .from("audio_ranges")
    .select("walkthrough_id")
    .eq("id", input.rangeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupError || !row) return { ok: false, reason: "Range not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Range not found." };

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("id", input.rangeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  if (error) {
    return { ok: false, reason: dbErrorReason(error, "Couldn’t delete the audio range. Try again.") };
  }
  return { ok: true };
}

/** Undo for deleteAudioRangeAction, and redo for a newly marked range. */
export async function restoreAudioRangeAction(
  input: DeleteAudioRangeInput,
): Promise<DeleteAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!input.rangeId) {
    return { ok: false, reason: "Missing range reference." };
  }

  const { data: row, error: lookupError } = await supabase
    .from("audio_ranges")
    .select("walkthrough_id, recording_id, node_id, deleted_at")
    .eq("id", input.rangeId)
    .maybeSingle();
  if (lookupError || !row) return { ok: false, reason: "Range not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Range not found." };
  if (!row.deleted_at) return { ok: true };

  const [{ data: node }, { data: recording }] = await Promise.all([
    supabase
      .from("nodes")
      .select("id")
      .eq("id", row.node_id)
      .eq("walkthrough_id", access.walkthroughId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("audio_recordings")
      .select("id")
      .eq("id", row.recording_id)
      .eq("walkthrough_id", access.walkthroughId)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);
  if (!node) return { ok: false, reason: "The node was deleted." };
  if (!recording) return { ok: false, reason: "The recording was deleted." };

  const { error } = await supabase
    .from("audio_ranges")
    .update({ deleted_at: null })
    .eq("id", input.rangeId)
    .eq("walkthrough_id", access.walkthroughId);
  if (error) return { ok: false, reason: dbErrorReason(error, "Couldn’t bring the audio range back. Try again.") };
  return { ok: true };
}
