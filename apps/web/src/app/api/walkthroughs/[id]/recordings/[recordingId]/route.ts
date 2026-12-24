import { randomUUID } from "node:crypto";
import { isRecordingDeletionMode } from "@walkthrough/shared";
import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
} from "@/lib/observability";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { isWalkthroughLocked } from "@/lib/walkthrough-lock-columns";
import { WALKTHROUGH_LOCKED } from "@/lib/walkthrough-lock-copy";

type RecordingRouteContext = {
  params: Promise<{ id: string; recordingId: string }>;
};

export async function DELETE(request: Request, context: RecordingRouteContext) {
  const requestId = request.headers.get("x-request-id") ?? randomUUID();
  const accessToken = bearerToken(request.headers.get("authorization"));
  if (!accessToken) return unauthorizedResponse();

  const { id: walkthroughId, recordingId } = await context.params;
  // Older app builds send no mode and keep the old audio-and-derived delete.
  const rawMode = new URL(request.url).searchParams.get("mode");
  const mode = rawMode ?? "audio_and_derived";
  if (
    !isUuid(walkthroughId) ||
    !isUuid(recordingId) ||
    !isRecordingDeletionMode(mode)
  ) {
    return Response.json(
      {
        ok: false,
        code: "invalid_request",
        reason: "Audio recording deletion request is invalid.",
      },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !auth.user) return unauthorizedResponse();
  const locked = await isWalkthroughLocked(admin, walkthroughId).catch(() => null);
  if (locked !== false) {
    return Response.json(
      locked
        ? { ok: false, code: "locked", reason: WALKTHROUGH_LOCKED }
        : { ok: false, code: "schedule_failed", reason: "Could not delete the recording. Try again." },
      { status: locked ? 409 : 503 },
    );
  }

  const { data: scheduled, error } = await admin.rpc(
    "schedule_audio_recording_deletion_for_walkthrough",
    mode === "audio_and_derived"
      ? {
          p_actor_id: auth.user.id,
          p_recording_id: recordingId,
          p_walkthrough_id: walkthroughId,
        }
      : {
          p_actor_id: auth.user.id,
          p_recording_id: recordingId,
          p_walkthrough_id: walkthroughId,
          p_mode: mode,
        },
  );
  if (error) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: "error",
      requestId,
      message: "Could not schedule mobile audio recording deletion.",
      context: {
        userId: auth.user.id,
        workflowId: recordingId,
        walkthroughId,
      },
      metadata: { reason: "recording_schedule_failed" },
      error,
    });
    return Response.json(
      {
        ok: false,
        code: "delete_unavailable",
        reason: "Audio recording could not be deleted.",
      },
      { status: 503 },
    );
  }
  if (scheduled !== true) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleteFailed,
      severity: "warn",
      requestId,
      message: "Mobile audio recording deletion was denied.",
      context: {
        userId: auth.user.id,
        workflowId: recordingId,
        walkthroughId,
      },
      metadata: { reason: "recording_access_denied" },
    });
    return Response.json(
      {
        ok: false,
        code: "forbidden",
        reason: "Audio recording deletion is not allowed.",
      },
      { status: 403 },
    );
  }

  emitObservabilityEvent({
    name: OBSERVABILITY_EVENTS.audioRecordingDeleted,
    severity: "info",
    requestId,
    message: "Scheduled mobile audio recording deletion.",
    context: {
      userId: auth.user.id,
      workflowId: recordingId,
      walkthroughId,
    },
    metadata: { cleanupDeferred: true, mode },
  });
  return Response.json({ ok: true });
}

function bearerToken(value: string | null) {
  const match = /^Bearer ([^\s]{1,4096})$/.exec(value ?? "");
  return match?.[1] ?? null;
}

function unauthorizedResponse() {
  return Response.json(
    { ok: false, code: "unauthorized", reason: "Authentication required." },
    { status: 401 },
  );
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
