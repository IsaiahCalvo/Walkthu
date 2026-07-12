"use server";

import { randomUUID } from "node:crypto";
import {
  computePausedDurationMs,
  computeRecordingDurationMs,
} from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
} from "@/lib/observability";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import {
  validateUploadedWalkthroughObjectRange,
} from "@/lib/uploaded-object-validation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  audioUploadStoragePath,
  canonicalAudioStoragePath,
} from "@/lib/audio-upload-finalization";
import { createClient } from "@/utils/supabase/server";

// =============================================================================
// PHASE 5 PLAN 01 — Audio lifecycle Server Actions (AUD-01 / AUD-02 / AUD-04).
// All return discriminated unions; never call redirect() — Phase 2 CONC-01
// lesson. Mobile (Phase 5 / AUD-03) owns actual audio capture; these actions
// only manage the *lifecycle row* + per-node range stamps.
// =============================================================================

export type StartWalkthroughRecordingInput = { walkthroughId: string };
export type StartWalkthroughRecordingResult =
  | { ok: true; recordingId: string }
  | { ok: false; reason: string };

export async function startWalkthroughRecordingAction(
  input: StartWalkthroughRecordingInput,
): Promise<StartWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }

  // Ownership check — also lets us bail with a clear message if the
  // walkthrough was deleted or doesn't belong to the caller.
  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (wtErr || !wt) {
    return { ok: false, reason: wtErr?.message ?? "Walkthrough not found." };
  }

  // AUD-01 idempotency: if there's already an active (ended_at IS NULL,
  // deleted_at IS NULL) recording for this walkthrough, return its id rather
  // than creating a second. The Phase 1 schema's
  // `audio_recordings_one_master_per_walkthrough_idx` enforces this at the
  // DB level too — but pre-checking gives us a clean `{ ok: true }` instead
  // of a unique-violation error in the common "user double-clicks Start" path.
  const { data: existing } = await supabase
    .from("audio_recordings")
    .select("id")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("ended_at", null)
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    return { ok: true, recordingId: existing.id };
  }

  const recordingId = randomUUID();
  const { data, error } = await supabase
    .from("audio_recordings")
    .insert({
      id: recordingId,
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      client_id: randomUUID(),
      started_at: new Date().toISOString(),
      // storage_path stays NULL — bytes are owned by Phase 5 mobile (AUD-03).
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not start recording." };
  }

  // The viewer top bar uses `router.refresh()` to pick up the new state, so
  // a `revalidatePath` here would just bounce the entire RSC stream and
  // remount the canvas/pin layers (Phase 03 lesson). Skip it.
  return { ok: true, recordingId: data.id };
}

export type EndWalkthroughRecordingInput = { recordingId: string };
export type EndWalkthroughRecordingResult =
  | { ok: true; durationMs: number }
  | { ok: false; reason: string };

export async function endWalkthroughRecordingAction(
  input: EndWalkthroughRecordingInput,
): Promise<EndWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  // Look up started_at + ended_at so we can compute duration AND bail if the
  // recording is already ended (idempotent end is a no-op success).
  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, started_at, ended_at, duration_ms, paused_at, paused_duration_ms")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }

  if (row.ended_at) {
    // Already ended — return the stored duration without overwriting.
    return { ok: true, durationMs: row.duration_ms ?? 0 };
  }

  const endedAt = new Date();
  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: endedAt,
  });
  const durationMs = computeRecordingDurationMs({
    startedAt: row.started_at,
    endedAt,
    pausedDurationMs,
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      ended_at: endedAt.toISOString(),
      duration_ms: durationMs,
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) {
    return { ok: false, reason: updateErr.message };
  }

  return { ok: true, durationMs };
}

export type PauseWalkthroughRecordingInput = { recordingId: string };
export type PauseWalkthroughRecordingResult =
  | { ok: true }
  | { ok: false; reason: string };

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
    .select("id, ended_at, paused_at")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (row.ended_at) return { ok: false, reason: "Recording has already ended." };
  if (row.paused_at) return { ok: true };

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({ paused_at: new Date().toISOString() })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };
  return { ok: true };
}

export type ResumeWalkthroughRecordingInput = { recordingId: string };
export type ResumeWalkthroughRecordingResult =
  | { ok: true; pausedDurationMs: number }
  | { ok: false; reason: string };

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
    .select("id, ended_at, paused_at, paused_duration_ms")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (row.ended_at) return { ok: false, reason: "Recording has already ended." };

  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: new Date(),
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };
  return { ok: true, pausedDurationMs };
}

// Web audio capture (Walkthrough-scoped). The browser MediaRecorder produces
// a single Opus/WebM (or mp4 on Safari) blob on Stop; this action grants a
// signed PUT URL for an immutable staging object. The companion attach action
// range-validates and promotes it to the canonical recording path before the
// row is attached. Mobile uses the same staging-to-canonical invariant.
const MAX_PIN_UPLOAD_BYTES = 100 * 1024 * 1024;
const SIGNED_READ_URL_TTL_SECONDS = 15 * 60;
const ALLOWED_WALKTHROUGH_AUDIO_MIME = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
]);

function mimeToExt(mime: string): string {
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/mp4" || mime === "audio/x-m4a" || mime === "audio/aac") return "m4a";
  if (mime === "audio/wav") return "wav";
  if (mime === "audio/webm") return "webm";
  if (mime === "image/svg+xml") return "svg";
  if (mime === "image/jpeg") return "jpg";
  if (mime.startsWith("image/")) return mime.slice("image/".length);
  if (mime.startsWith("video/")) return mime.slice("video/".length);
  return "";
}

export type CreateWalkthroughRecordingUploadUrlInput = {
  recordingId: string;
  mimeType: string;
  sizeBytes: number;
};
export type CreateWalkthroughRecordingUploadUrlResult =
  | { ok: true; uploadUrl: string; storagePath: string; mimeType: string }
  | { ok: false; reason: string };

export async function createWalkthroughRecordingUploadUrlAction(
  input: CreateWalkthroughRecordingUploadUrlInput,
): Promise<CreateWalkthroughRecordingUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) return { ok: false, reason: "Missing recording reference." };
  if (input.sizeBytes <= 0) return { ok: false, reason: "Empty audio." };
  if (input.sizeBytes > MAX_PIN_UPLOAD_BYTES) {
    return { ok: false, reason: "Audio too large (max 100 MB)." };
  }
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    additionalBytes: input.sizeBytes,
  });
  if (!storageQuota.ok) return storageQuota;

  const bareType = (input.mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_WALKTHROUGH_AUDIO_MIME.has(bareType)) {
    return { ok: false, reason: "Unsupported audio MIME." };
  }
  const ext = mimeToExt(bareType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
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
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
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
    return { ok: false, reason: "Recording already has audio attached." };
  }

  // Path MUST start with `${user.id}/` to satisfy the bucket's INSERT RLS
  // policy (mirrors the per-pin media path in createSignedUploadUrlForPinMediaAction).
  const storagePath = audioUploadStoragePath({
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    recordingId: rec.id,
    contentType: bareType,
  });

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: "error",
      message: "Could not sign walkthrough recording upload URL.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        bucket: "walkthrough-assets",
        mimeType: bareType,
      },
      error: signErr,
    });
    return { ok: false, reason: signErr?.message ?? "Could not create upload URL." };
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

  return { ok: true, uploadUrl: signed.signedUrl, storagePath, mimeType: bareType };
}

export type AttachWalkthroughRecordingStoragePathInput = {
  recordingId: string;
  storagePath: string;
};
export type AttachWalkthroughRecordingStoragePathResult =
  | { ok: true }
  | { ok: false; reason: string };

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
    .select("id, storage_path, walkthrough_id")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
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
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  const uploadMimeType = mimeForAudioUploadPath(input.storagePath);
  const expectedUploadPath = uploadMimeType
    ? audioUploadStoragePath({
        userId: user.id,
        walkthroughId: rec.walkthrough_id,
        recordingId: rec.id,
        contentType: uploadMimeType,
      })
    : "";
  if (!uploadMimeType || input.storagePath !== expectedUploadPath) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "warn",
      message: "Rejected mismatched walkthrough recording storage path.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: "path_mismatch",
      },
    });
    return { ok: false, reason: "Storage path does not match recording." };
  }
  const canonicalPath = canonicalAudioStoragePath({
    userId: user.id,
    walkthroughId: rec.walkthrough_id,
    recordingId: rec.id,
    contentType: uploadMimeType,
  });
  if (rec.storage_path === canonicalPath) {
    return { ok: true };
  }
  const admin = createSupabaseAdminClient();
  if (rec.storage_path && rec.storage_path !== canonicalPath) {
    await admin.storage
      .from("walkthrough-assets")
      .remove([expectedUploadPath]);
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "warn",
      message: "Recording already has different audio attached.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: "different_storage_path_exists",
      },
    });
    return { ok: false, reason: "Recording already has different audio attached." };
  }

  let actualUpload = await validateUploadedWalkthroughObjectRange({
    supabase,
    quotaSupabase: supabase,
    storagePath: input.storagePath,
    maxBytes: MAX_PIN_UPLOAD_BYTES,
    plan: user.accountPlan,
    allowedMimeTypes: ALLOWED_WALKTHROUGH_AUDIO_MIME,
  });
  let canonicalReady = false;
  if (!actualUpload.ok && actualUpload.code === "object_missing") {
    actualUpload = await validateUploadedWalkthroughObjectRange({
      supabase,
      quotaSupabase: supabase,
      storagePath: canonicalPath,
      maxBytes: MAX_PIN_UPLOAD_BYTES,
      plan: user.accountPlan,
      allowedMimeTypes: ALLOWED_WALKTHROUGH_AUDIO_MIME,
    });
    canonicalReady = actualUpload.ok;
  }
  if (!actualUpload.ok) {
    if (!canonicalReady && actualUpload.quarantine) {
      await admin.storage
        .from("walkthrough-assets")
        .remove([expectedUploadPath]);
    }
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "warn",
      message: "Rejected uploaded walkthrough recording bytes.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: "uploaded_object_validation_failed",
      },
    });
    return { ok: false, reason: actualUpload.reason };
  }
  if (actualUpload.mimeType !== uploadMimeType) {
    if (!canonicalReady) {
      await admin.storage
        .from("walkthrough-assets")
        .remove([expectedUploadPath]);
    }
    return { ok: false, reason: "Uploaded audio type does not match its path." };
  }

  if (!canonicalReady) {
    const { error: moveError } = await admin.storage
      .from("walkthrough-assets")
      .move(expectedUploadPath, canonicalPath);
    if (moveError) {
      const promoted = await validateUploadedWalkthroughObjectRange({
        supabase,
        quotaSupabase: supabase,
        storagePath: canonicalPath,
        maxBytes: MAX_PIN_UPLOAD_BYTES,
        plan: user.accountPlan,
        allowedMimeTypes: ALLOWED_WALKTHROUGH_AUDIO_MIME,
      });
      if (!promoted.ok || promoted.mimeType !== uploadMimeType) {
        return { ok: false, reason: "Uploaded audio could not be promoted." };
      }
      actualUpload = promoted;
    }
  }

  const { data: attached, error: updateErr } = await admin
    .from("audio_recordings")
    .update({ storage_path: canonicalPath })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .eq("walkthrough_id", rec.walkthrough_id)
    .is("deleted_at", null)
    .is("storage_path", null)
    .select("id")
    .maybeSingle();
  if (updateErr) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "error",
      message: "Could not persist walkthrough recording storage path.",
      context: {
        userId: user.id,
        workflowId: rec.id,
        walkthroughId: rec.walkthrough_id,
      },
      metadata: {
        reason: "recording_update_failed",
      },
      error: updateErr,
    });
    return { ok: false, reason: updateErr.message };
  }
  if (!attached) {
    const { data: current } = await admin
      .from("audio_recordings")
      .select("storage_path")
      .eq("id", input.recordingId)
      .eq("owner_id", user.id)
      .eq("walkthrough_id", rec.walkthrough_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (current?.storage_path !== canonicalPath) {
      if (current?.storage_path) {
        await admin.storage
          .from("walkthrough-assets")
          .remove([canonicalPath]);
      }
      return {
        ok: false,
        reason: "Recording already has different audio attached.",
      };
    }
  }

  emitObservabilityEvent({
    name: OBSERVABILITY_EVENTS.audioStorageAttached,
    severity: "info",
    message: "Attached walkthrough recording storage path.",
    context: {
      userId: user.id,
      workflowId: rec.id,
      walkthroughId: rec.walkthrough_id,
    },
  });

  return { ok: true };
}

export type DeleteWalkthroughRecordingInput = { recordingId: string };
export type DeleteWalkthroughRecordingResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function deleteWalkthroughRecordingAction(
  input: DeleteWalkthroughRecordingInput,
): Promise<DeleteWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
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
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }

  const now = new Date().toISOString();

  // Soft-delete the row (matches Phase 1 SyncableEntity convention; the
  // mobile sync outbox can later replay this delete without losing the
  // audit trail of the original recording's existence).
  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({ deleted_at: now })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: "error",
      message: "Could not soft-delete walkthrough recording.",
      context: {
        userId: user.id,
        workflowId: rec.id,
      },
      metadata: {
        reason: "recording_update_failed",
      },
      error: updateErr,
    });
    return { ok: false, reason: updateErr.message };
  }

  // Cascade soft-delete to dependent rows so the panel doesn't render
  // orphaned transcripts / action items / per-pin range chips for a
  // session that no longer exists. All best-effort — on partial failure
  // the recording is still gone from the user's perspective; the orphans
  // become a sweeper concern.
  const { data: transcriptRows } = await supabase
    .from("transcripts")
    .select("id")
    .eq("recording_id", rec.id)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  const transcriptIds = (transcriptRows ?? []).map(
    (row: { id: string }) => row.id,
  );
  if (transcriptIds.length > 0) {
    await supabase
      .from("action_items")
      .update({ deleted_at: now })
      .in("transcript_id", transcriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcript_cues")
      .update({ deleted_at: now })
      .in("transcript_id", transcriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcripts")
      .update({ deleted_at: now })
      .in("id", transcriptIds)
      .eq("owner_id", user.id);
  }
  await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("recording_id", rec.id)
    .eq("owner_id", user.id);

  // Best-effort storage cleanup. The recording is logically gone even if
  // the bytes linger.
  if (rec.storage_path) {
    const { error: rmErr } = await createSupabaseAdminClient().storage
      .from("walkthrough-assets")
      .remove([rec.storage_path]);
    if (rmErr) {
      emitObservabilityEvent({
        name: OBSERVABILITY_EVENTS.storageCleanupFailed,
        severity: "warn",
        message: "Walkthrough recording storage cleanup failed.",
        context: {
          userId: user.id,
          workflowId: rec.id,
        },
        metadata: {
          bucket: "walkthrough-assets",
          domain: "audio_recordings",
        },
        error: rmErr,
      });
    }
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
      transcriptCount: transcriptIds.length,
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
  | { ok: true; rangeId: string }
  | { ok: false; reason: string };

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

  // Resolve the recording's walkthrough_id (also enforces ownership).
  const { data: rec, error: recErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (recErr || !rec) {
    return { ok: false, reason: recErr?.message ?? "Recording not found." };
  }

  // Sanity-check the node belongs to the same walkthrough + same owner.
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (nodeErr || !node) {
    return { ok: false, reason: nodeErr?.message ?? "Node not found." };
  }
  if (node.walkthrough_id !== rec.walkthrough_id) {
    return { ok: false, reason: "Node and recording belong to different walkthroughs." };
  }

  const endMs = input.endMs ?? null;
  const durationMs = endMs === null ? null : Math.max(0, endMs - input.startMs);
  const rangeId = randomUUID();

  const { data, error } = await supabase
    .from("audio_ranges")
    .insert({
      id: rangeId,
      owner_id: user.id,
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
    return { ok: false, reason: error?.message ?? "Could not attach range." };
  }

  return { ok: true, rangeId: data.id };
}

// =============================================================================
// PHASE 5 PLAN 02 — Playback timeline + audio_ranges support actions.
// =============================================================================

export type GetSignedReadUrlForRecordingInput = { recordingId: string };
export type GetSignedReadUrlForRecordingResult =
  | { ok: true; signedReadUrl: string }
  | { ok: false; reason: string };

/**
 * Plan 02: signed-read URL for an `audio_recordings` row's `storage_path`.
 *
 * Recordings live in `audio_recordings`, NOT `media_assets`, so the existing
 * `getSignedReadUrlForMediaAssetAction` cannot be reused — it queries
 * `media_assets` by id. Same 24h TTL pattern.
 *
 * Returns `{ ok: false }` if the recording row exists but has no
 * `storage_path` (Phase 5 mobile owns byte capture, AUD-03 pending — most
 * dev-time recordings have NULL `storage_path` until manually patched).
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
    .select("storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (!row.storage_path) {
    return {
      ok: false,
      reason:
        "Recording has no audio file yet (mobile capture pending — AUD-03).",
    };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_READ_URL_TTL_SECONDS);
  if (signErr || !signed) {
    return {
      ok: false,
      reason: signErr?.message ?? "Could not create read URL.",
    };
  }

  return { ok: true, signedReadUrl: signed.signedUrl };
}

export type DeleteAudioRangeInput = { rangeId: string };
export type DeleteAudioRangeResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Plan 02: soft-delete an `audio_ranges` row. Per-node chip ✕ tap path.
 * Soft-delete matches Phase 1 SyncableEntity convention so the offline
 * outbox path (Phase 5 mobile) can later replay deletes without losing the
 * audit trail.
 */
export async function deleteAudioRangeAction(
  input: DeleteAudioRangeInput,
): Promise<DeleteAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.rangeId) {
    return { ok: false, reason: "Missing range reference." };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("id", input.rangeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  if (error) {
    return { ok: false, reason: error.message };
  }
  return { ok: true };
}
